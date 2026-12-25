from flask import Blueprint, request, jsonify
from flask_jwt_extended import jwt_required, get_jwt_identity
from app.shared.extensions import db
from app.modules.nutrition.domain.hydration import HydrationLog, HydrationGoal
from datetime import datetime, timedelta
from app.shared.user_timezone import timezone_for
from app.shared.utils.timezone import day_bounds, local_date, today_in
from app.shared.validation import number
from app.modules.nutrition.application.goals import water_goal
from app.modules.nutrition.application.diary import day_total, log_water
from collections import defaultdict
import uuid

hydration_bp = Blueprint('hydration', __name__)


@hydration_bp.route('/goal', methods=['POST'])
@jwt_required()
def set_goal():
    """Set the daily water goal: { goal_amount_ml }."""
    user_id = uuid.UUID(get_jwt_identity())
    data = request.get_json(silent=True)
    try:
        amount = number(data.get('goal_amount_ml') if isinstance(data, dict) else None, 500, 10000,
                        'a meta de água em ml', integer=True)
    except ValueError as error:
        return jsonify({"msg": str(error)}), 400

    goal = HydrationGoal.query.filter_by(user_id=user_id).first()
    if not goal:
        goal = HydrationGoal(user_id=user_id, daily_goal_ml=amount)
        db.session.add(goal)
    else:
        goal.daily_goal_ml = amount
    db.session.commit()
    return jsonify({"msg": "Hydration goal updated", "goal_ml": goal.daily_goal_ml}), 200


@hydration_bp.route('/log', methods=['POST'])
@jwt_required()
def log_intake():
    """Log water: { amount_ml }. Answers with the log id and the day's total."""
    user_id = uuid.UUID(get_jwt_identity())
    data = request.get_json(silent=True)
    try:
        amount = number(data.get('amount_ml') if isinstance(data, dict) else None, 1, 5000,
                        'a quantidade de água em ml', integer=True)
    except ValueError as error:
        return jsonify({"msg": str(error)}), 400
    log, total, goal = log_water(user_id, amount)
    return jsonify({"msg": "Intake logged", "id": str(log.id), "amount_ml": amount,
                    "total_intake_ml": total, "daily_goal_ml": goal}), 201


@hydration_bp.route('/log/last', methods=['DELETE'])
@jwt_required()
def undo_last_intake():
    """Undo: removes the most recent water logged today."""
    user_id = uuid.UUID(get_jwt_identity())
    tz = timezone_for(user_id)
    today = today_in(tz)
    start, end = day_bounds(today, today, tz)
    log = HydrationLog.query.filter(HydrationLog.user_id == user_id, HydrationLog.logged_at >= start,
                                    HydrationLog.logged_at < end).order_by(HydrationLog.logged_at.desc()).first()
    if not log:
        return jsonify({"msg": "Nenhum registro de água hoje."}), 404
    amount = log.amount_ml
    db.session.delete(log)
    db.session.commit()
    return jsonify({"amount_ml": amount, "total_intake_ml": day_total(user_id, today, tz)}), 200


@hydration_bp.route('/daily', methods=['GET'])
@jwt_required()
def get_daily_hydration():
    """
    Get daily hydration stats
    ---
    tags:
      - Hydration
    parameters:
      - in: query
        name: date
        type: string
        description: Date in YYYY-MM-DD format, in the person's timezone (default today)
    responses:
      200:
        description: Daily hydration stats
    """
    user_id = uuid.UUID(get_jwt_identity())
    tz = timezone_for(user_id)
    date_str = request.args.get('date', today_in(tz).isoformat())
    
    try:
        query_date = datetime.fromisoformat(date_str).date()
    except ValueError:
        return jsonify({"msg": "Invalid date format"}), 400
        
    # Get Goal
    target = water_goal(user_id)
    
    total_intake = day_total(user_id, query_date, tz)
    
    return jsonify({
        "date": date_str,
        "total_intake_ml": total_intake,
        "daily_goal_ml": target,
        "percentage": round((total_intake / target) * 100, 1) if target > 0 else 0
    }), 200

@hydration_bp.route('/history', methods=['GET'])
@jwt_required()
def get_hydration_history():
    """
    Get hydration history (last 30 days)
    ---
    tags:
      - Hydration
    responses:
      200:
        description: List of daily hydration totals
    """
    user_id = uuid.UUID(get_jwt_identity())
    tz = timezone_for(user_id)
    today = today_in(tz)
    start, _ = day_bounds(today - timedelta(days=30), today, tz)
    
    # Get all logs from last 30 days
    logs = HydrationLog.query.filter(
        HydrationLog.user_id == user_id,
        HydrationLog.logged_at >= start
    ).order_by(HydrationLog.logged_at.asc()).all()
    
    # Group by the person's calendar day
    daily_totals = defaultdict(int)
    
    for log in logs:
        daily_totals[local_date(log.logged_at, tz).isoformat()] += log.amount_ml
    
    # Convert to sorted list
    data = [
        {"date": date, "value": int(total)}
        for date, total in sorted(daily_totals.items())
    ]
    
    return jsonify(data), 200
