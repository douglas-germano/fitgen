from flask import Blueprint, request, jsonify
from flask_jwt_extended import jwt_required, get_jwt_identity
from app.shared.extensions import db
from app.modules.nutrition.domain.hydration import HydrationLog, HydrationGoal
from datetime import datetime, timedelta
from sqlalchemy import func
from app.shared.user_timezone import timezone_for
from app.shared.utils.timezone import day_bounds, local_date, now_cuiaba, today_in
from collections import defaultdict
import uuid

hydration_bp = Blueprint('hydration', __name__)


def _day_total(user_id, day, tz):
    """ml logged on `day` as lived in `tz`."""
    start, end = day_bounds(day, day, tz)
    return int(db.session.query(func.coalesce(func.sum(HydrationLog.amount_ml), 0)).filter(
        HydrationLog.user_id == user_id, HydrationLog.logged_at >= start, HydrationLog.logged_at < end).scalar())

@hydration_bp.route('/goal', methods=['POST'])
@jwt_required()
def set_goal():
    """
    Set daily hydration goal
    ---
    tags:
      - Hydration
    parameters:
      - in: body
        name: body
        schema:
          type: object
          required:
            - goal_amount_ml
          properties:
            goal_amount_ml:
              type: integer
    responses:
      200:
        description: Hydration goal updated
      400:
        description: Goal amount required
    """
    user_id = uuid.UUID(get_jwt_identity())
    data = request.get_json()
    
    amount = data.get('goal_amount_ml')
    if not amount:
        return jsonify({"msg": "goal_amount_ml is required"}), 400
        
    goal = HydrationGoal.query.filter_by(user_id=user_id).first()
    if not goal:
        goal = HydrationGoal(user_id=user_id, daily_goal_ml=amount)
        db.session.add(goal)
    else:
        goal.daily_goal_ml = amount
        goal.updated_at = now_cuiaba()
        
    db.session.commit()
    return jsonify({"msg": "Hydration goal updated", "goal_ml": goal.daily_goal_ml}), 200

@hydration_bp.route('/log', methods=['POST'])
@jwt_required()
def log_intake():
    """
    Log water intake
    ---
    tags:
      - Hydration
    parameters:
      - in: body
        name: body
        schema:
          type: object
          required:
            - amount_ml
          properties:
            amount_ml:
              type: integer
    responses:
      201:
        description: Intake logged
      400:
        description: Amount required
    """
    user_id = uuid.UUID(get_jwt_identity())
    data = request.get_json()
    
    amount = data.get('amount_ml')
    if not amount:
        return jsonify({"msg": "amount_ml is required"}), 400
        
    log = HydrationLog(
        user_id=user_id,
        amount_ml=amount,
        logged_at=now_cuiaba()
    )
    
    db.session.add(log)
    db.session.commit()

    tz = timezone_for(user_id)
    today = local_date(log.logged_at, tz)
    
    # Check for Goal Achievement
    try:
        from app.modules.communication.application.notification_service import NotificationService
        
        # Recalculate total including new log
        total = _day_total(user_id, today, tz)
        
        # Get goal
        goal_obj = HydrationGoal.query.filter_by(user_id=user_id).first()
        target = goal_obj.daily_goal_ml if goal_obj else 2500
        
        if total >= target:
            NotificationService.trigger_notification(
                user_id=user_id,
                type='goal',
                title='Meta de Hidratação Atingida! 💧',
                message=f'Parabéns! Você atingiu sua meta de {target}ml de água hoje.',
                link_type='hydration'
            )
    except Exception as e:
        print(f"Notification error: {e}")

    # Gamification
    try:
        from app.modules.gamification.application.service import GamificationService
        
        # Calculate if goal is met (Simplified logic, reusing total from above)
        is_goal_met = False
        
        # Re-calc total for today (robustness)
        total = _day_total(user_id, today, tz)
        
        goal_obj = HydrationGoal.query.filter_by(user_id=user_id).first()
        target = goal_obj.daily_goal_ml if goal_obj else 2500
        
        if total >= target:
            is_goal_met = True
            
        GamificationService.handle_activity(user_id, 'hydration_log', is_goal_met=is_goal_met)
        if is_goal_met:
            from app.modules.community.application import publisher
            publisher.on_hydration_goal(user_id, total, target, today)
            
    except Exception as e:
        print(f"Gamification error: {e}")
    
    return jsonify({"msg": "Intake logged", "amount_ml": amount}), 201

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
        query_date = datetime.fromisoformat(date_str).date() if 'T' in date_str else datetime.strptime(date_str, '%Y-%m-%d').date()
    except ValueError:
        try:
             # Fallback for when fromisoformat fails on simple date string on some python versions or if frontend sends diff format
            query_date = datetime.strptime(date_str, '%Y-%m-%d').date()
        except:
             return jsonify({"msg": "Invalid date format"}), 400
        
    # Get Goal
    goal = HydrationGoal.query.filter_by(user_id=user_id).first()
    target = goal.daily_goal_ml if goal else 2500 # Default 2.5L
    
    total_intake = _day_total(user_id, query_date, tz)
    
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
