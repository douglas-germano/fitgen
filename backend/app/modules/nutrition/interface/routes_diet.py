import os
import threading
import uuid

from flask import Blueprint, current_app, jsonify, request
from flask_jwt_extended import get_jwt_identity, jwt_required

from app.modules.nutrition.application import diet_plans
from app.modules.nutrition.domain.diet import DietPlan, DietPreference
from app.shared.extensions import ai_limit, db
from app.shared.job_state import jobs
from app.shared.utils.timezone import iso_utc
from app.shared.validation import number, text

diet_bp = Blueprint('diet', __name__)

TEXT_FIELDS = {'allergies': (1000, 'as alergias'), 'dislikes': (1000, 'os alimentos que não gosta')}
CHOICE_FIELDS = {'goal': diet_plans.GOALS, 'budget': diet_plans.BUDGETS, 'ingredient_access': diet_plans.INGREDIENTS,
                 'prep_time': diet_plans.PREP_TIMES}
FAILED = 'Não consegui montar seu cardápio agora. Tente de novo em instantes.'
# The lock outlives the slowest answer; if the process dies mid-job it expires and the person can start again.
JOB_LOCK_SECONDS = 300


def preference_changes(data):
    """Only the fields that were sent, so a form that doesn't show one never erases it."""
    if not isinstance(data, dict) or not data:
        raise ValueError('Informe suas preferências.')
    changes = {}
    for field, options in CHOICE_FIELDS.items():
        if field in data:
            if data[field] is not None and data[field] not in options:
                raise ValueError('Revise as opções escolhidas.')
            changes[field] = data[field]
    for field, (limit, label) in TEXT_FIELDS.items():
        if field in data:
            changes[field] = text(data[field], limit, label, optional=True) or ''
    if 'restrictions' in data:
        values = data['restrictions'] or []
        if not isinstance(values, list) or len(values) > 30 or any(not isinstance(v, str) or len(v) > 80 for v in values):
            raise ValueError('Revise as restrições alimentares.')
        changes['restrictions'] = values
    if 'meals_per_day' in data:
        changes['meals_per_day'] = number(data['meals_per_day'], 1, 8, 'as refeições por dia', integer=True, optional=True)
    if 'calorie_goal' in data:
        changes['calorie_goal'] = number(data['calorie_goal'], 500, 10000, 'a meta de calorias', integer=True, optional=True)
    if 'cooks_at_home' in data:
        cooks = data['cooks_at_home']
        cooks = {True: 'sim_todas', False: 'nao'}.get(cooks, cooks) if isinstance(cooks, bool) else cooks
        changes['cooks_at_home'] = text(cooks, 20, 'se você cozinha em casa', optional=True)
    return changes


@diet_bp.route('/onboarding', methods=['GET'])
@jwt_required()
def get_diet_preferences():
    """The saved meal preferences; 404 when there are none yet."""
    pref = DietPreference.query.filter_by(user_id=uuid.UUID(get_jwt_identity())).first()
    if not pref:
        return jsonify({"msg": "Nenhuma preferência salva."}), 404
    return jsonify({field: getattr(pref, field) for field in (
        'goal', 'restrictions', 'allergies', 'dislikes', 'budget', 'ingredient_access', 'meals_per_day', 'cooks_at_home',
        'prep_time', 'calorie_goal')}), 200


@diet_bp.route('/onboarding', methods=['POST'])
@jwt_required()
def save_diet_preferences():
    """Save meal preferences: goal, restrictions, allergies, dislikes, budget, ingredient_access, meals_per_day,
    cooks_at_home, prep_time, calorie_goal. Fields left out keep their value."""
    user_id = uuid.UUID(get_jwt_identity())
    try:
        changes = preference_changes(request.get_json(silent=True))
    except ValueError as error:
        return jsonify({"msg": str(error)}), 400
    pref = DietPreference.query.filter_by(user_id=user_id).first()
    if not pref:
        pref = DietPreference(user_id=user_id, restrictions=[], allergies='', dislikes='')
        db.session.add(pref)
    for field, value in changes.items():
        setattr(pref, field, value)
    db.session.commit()
    return jsonify({"msg": "Preferences saved", "id": str(pref.id)}), 201


def _job_key(user_id):
    return f'diet-week:{user_id}'


def _run_job(app, user_id):
    """Writes the week outside the request: it can take longer than a phone waits for an answer."""
    result = {'status': 'failed', 'plan_id': None}
    with app.app_context():
        try:
            pref = DietPreference.query.filter_by(user_id=user_id).first()
            plan = diet_plans.generate_week(user_id, pref)
            result = {'status': 'done', 'plan_id': str(plan.id)}
        except diet_plans.DietPlanError as error:
            app.logger.warning('diet plan refused: %s', error)
        except Exception:  # noqa: BLE001
            app.logger.exception('diet plan failed')
        finally:
            db.session.remove()
            jobs.finish(_job_key(user_id), result)


def _job_response(job):
    if job['status'] == 'done':
        return jsonify({"msg": "Diet plan generated successfully", "status": "done", "plan_id": job['plan_id']}), 201
    if job['status'] == 'failed':
        return jsonify({"msg": FAILED, "status": "failed"}), 503
    return jsonify({"msg": "Seu cardápio está sendo montado.", "status": "pending"}), 202


@diet_bp.route('/generate', methods=['POST'])
@jwt_required()
@ai_limit('diet_generate', '10 per day')
def generate_diet_plan():
    """Create the week's meal plan. 201 when ready, 202 while still working (ask /generate/status)."""
    user_id = uuid.UUID(get_jwt_identity())
    if not DietPreference.query.filter_by(user_id=user_id).first():
        return jsonify({"msg": "Escolha suas preferências antes de montar o cardápio."}), 400
    key = _job_key(user_id)
    if jobs.claim(key, JOB_LOCK_SECONDS):
        jobs.set(key, {'status': 'pending', 'plan_id': None})
        threading.Thread(target=_run_job, args=(current_app._get_current_object(), user_id), daemon=True,
                         name=f'diet-week-{user_id}').start()
    db.session.remove()  # don't hold a connection while waiting
    wait = float(os.environ.get('DIET_WAIT_SECONDS', '45'))
    return _job_response(jobs.wait(key, timeout=wait) or {'status': 'pending'})


@diet_bp.route('/generate/status', methods=['GET'])
@jwt_required()
def diet_plan_status():
    """status: idle, pending, done or failed."""
    job = jobs.get(_job_key(uuid.UUID(get_jwt_identity())))
    if not job:
        return jsonify({"status": "idle"}), 200
    return _job_response(job)[0], 200


def _active_plan(user_id):
    return DietPlan.query.filter_by(user_id=user_id, is_active=True).order_by(DietPlan.created_at.desc()).first()


@diet_bp.route('/plan', methods=['GET'])
@jwt_required()
def get_current_diet_plan():
    """The active meal plan; 404 when there is none."""
    plan = _active_plan(uuid.UUID(get_jwt_identity()))
    if not plan:
        return jsonify({"msg": "Você ainda não tem um cardápio."}), 404
    return jsonify({
        "id": str(plan.id),
        "weekly_plan": plan.weekly_plan,
        "shopping_list": plan.shopping_list,
        "macro_targets": plan.macro_targets,
        "created_at": iso_utc(plan.created_at)
    }), 200


@diet_bp.route('/regenerate-day', methods=['POST'])
@jwt_required()
@ai_limit('diet_regenerate_day', '30 per day')
def regenerate_day_plan():
    """New meals for one day of the active plan: { day: "segunda" }."""
    user_id = uuid.UUID(get_jwt_identity())
    data = request.get_json(silent=True)
    day = data.get('day') if isinstance(data, dict) else None
    if day not in diet_plans.DAYS:
        return jsonify({"msg": "Escolha o dia que quer refazer."}), 400
    pref = DietPreference.query.filter_by(user_id=user_id).first()
    plan = _active_plan(user_id)
    if not pref or not plan:
        return jsonify({"msg": "Você ainda não tem um cardápio."}), 404
    try:
        meals = diet_plans.regenerate_day(user_id, pref, plan.id, day)
    except Exception as error:  # noqa: BLE001
        db.session.rollback()
        current_app.logger.warning('diet day failed: %s', type(error).__name__)
        return jsonify({"msg": "Não consegui refazer esse dia agora. Tente de novo em instantes."}), 503
    if meals is None:
        return jsonify({"msg": "O cardápio mudou. Atualize a tela e tente de novo."}), 409
    return jsonify({"msg": "Day regenerated", "day_plan": meals}), 200


@diet_bp.route('/shopping-list', methods=['PUT'])
@jwt_required()
def update_shopping_list():
    """Save the shopping list of the active plan (checks and prices)."""
    data = request.get_json(silent=True)
    items = data.get('shopping_list') if isinstance(data, dict) else None
    if not isinstance(items, list) or len(items) > 300 or any(not isinstance(item, dict) for item in items):
        return jsonify({"msg": "Lista de compras inválida."}), 400
    plan = _active_plan(uuid.UUID(get_jwt_identity()))
    if not plan:
        return jsonify({"msg": "Você ainda não tem um cardápio."}), 404
    plan.shopping_list = items
    db.session.commit()
    return jsonify({"msg": "Shopping list updated"}), 200


@diet_bp.route('/plan/<uuid:plan_id>/meal-swap', methods=['PUT'])
@jwt_required()
def swap_planned_meal(plan_id):
    """Copy an existing meal of the same type into the selected day."""
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return jsonify({'msg': 'Selecione uma alternativa do plano.'}), 400
    day, source_day, slot = (data.get(key) for key in ('day', 'source_day', 'slot'))
    if not all(isinstance(value, str) for value in (day, source_day, slot)) or day == source_day:
        return jsonify({'msg': 'Selecione uma alternativa de outro dia.'}), 400
    user_id = uuid.UUID(get_jwt_identity())
    plan = DietPlan.query.filter_by(id=plan_id, user_id=user_id, is_active=True).with_for_update().first()
    if not plan:
        return jsonify({'msg': 'Plano alimentar ativo não encontrado.'}), 404
    weekly = plan.weekly_plan or {}
    target = weekly.get(day) or {}
    replacement = (weekly.get(source_day) or {}).get(slot)
    if not isinstance(target.get(slot), dict) or not isinstance(replacement, dict):
        return jsonify({'msg': 'O cardápio mudou. Atualize o plano e revise a troca.'}), 409
    if target[slot] != data.get('expected_current') or replacement != data.get('expected_meal'):
        return jsonify({'msg': 'A alternativa mudou. Atualize o plano e revise a troca.'}), 409
    plan.weekly_plan = {**weekly, day: {**target, slot: replacement}}
    db.session.commit()
    return jsonify({'msg': 'Refeição atualizada.'})
