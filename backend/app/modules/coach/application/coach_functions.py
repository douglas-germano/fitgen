"""
Coach Function Calling Service

Provides executable functions for the AI Coach to perform actions
like logging meals, water, workouts, and fetching user data.
"""

import logging
import uuid

from app.modules.analytics.application.metrics_service import MetricsService
from app.modules.analytics.domain.body_metrics import BodyMetric
from app.modules.nutrition.application import diary
from app.modules.nutrition.application.goals import water_goal
from app.modules.nutrition.domain.hydration import HydrationLog
from app.modules.nutrition.domain.models import Meal
from app.modules.training.application.schedule import next_workout
from app.modules.training.application.session_service import start_session
from app.modules.training.domain.models import Exercise, ExerciseLog, WorkoutDay, WorkoutSession
from app.shared.extensions import db
from app.shared.user_timezone import day_window, timezone_for
from app.shared.utils.timezone import local_date
from app.shared.validation import number, text

log = logging.getLogger(__name__)


class CoachFunctions:
    """Executable functions for AI Coach"""
    
    # ==================== NUTRITION FUNCTIONS ====================
    
    @staticmethod
    def log_meal(user_id, name, calories, protein=0, carbs=0, fats=0) -> dict:
        """Registra uma refeição, com a mesma sequência, XP e avisos da tela de Nutrição."""
        values = {key: number(value or 0, 0, high, label) for key, value, high, label in (
            ('calories', calories, 10000, 'as calorias'), ('protein', protein, 1000, 'a proteína'),
            ('carbs', carbs, 2000, 'os carboidratos'), ('fats', fats, 1000, 'as gorduras'))}
        name = text(name, 255, 'o nome da refeição')
        diary.log_meal(uuid.UUID(user_id), name=name, by_ai=True, **values)
        return {"success": True, "message": f"Refeição '{name}' registrada com sucesso!", "data": values}

    @staticmethod
    def get_nutrition_summary(user_id: str, days: int = 1) -> dict:
        """
        Retorna resumo nutricional de um período
        
        Args:
            user_id: ID do usuário
            days: Número de dias (padrão: 1 para hoje)
        """
        try:
            days = number(days, 1, 366, 'o período em dias', integer=True)
            start, end = day_window(user_id, days)
            
            meals = Meal.query.filter(
                Meal.user_id == user_id,
                Meal.consumed_at >= start,
                Meal.consumed_at < end
            ).all()
            
            total_calories = sum(m.calories or 0 for m in meals)
            total_protein = sum(m.protein_g or 0 for m in meals)
            total_carbs = sum(m.carbs_g or 0 for m in meals)
            total_fats = sum(m.fat_g or 0 for m in meals)
            
            avg_calories = total_calories / days if days > 0 else 0
            
            return {
                "success": True,
                "period_days": days,
                "total_meals": len(meals),
                "totals": {
                    "calories": total_calories,
                    "protein": total_protein,
                    "carbs": total_carbs,
                    "fats": total_fats
                },
                "averages": {
                    "calories_per_day": round(avg_calories, 1),
                    "protein_per_day": round(total_protein / days, 1) if days > 0 else 0,
                }
            }
        except Exception as e:
            log.warning("coach read failed: %s", type(e).__name__)
            return {"success": False, "error": "Não consegui ler esses dados agora"}
    
    @staticmethod
    def get_calorie_breakdown(user_id: str, days: int = 7) -> dict:
        """
        Análise detalhada de calorias por período
        
        Args:
            user_id: ID do usuário
            days: Número de dias (padrão: 7)
        """
        try:
            days = number(days, 1, 366, 'o período em dias', integer=True)
            start, end = day_window(user_id, days)
            
            meals = Meal.query.filter(
                Meal.user_id == user_id,
                Meal.consumed_at >= start,
                Meal.consumed_at < end
            ).all()
            
            # Agrupar por dia
            tz = timezone_for(user_id)
            daily_calories = {}
            for meal in meals:
                day = local_date(meal.consumed_at, tz).isoformat()
                if day not in daily_calories:
                    daily_calories[day] = 0
                daily_calories[day] += meal.calories or 0
            
            total = sum(daily_calories.values())
            avg = total / days if days > 0 else 0
            
            return {
                "success": True,
                "period_days": days,
                "total_calories": total,
                "average_per_day": round(avg, 1),
                "daily_breakdown": daily_calories,
                "highest_day": max(daily_calories.items(), key=lambda x: x[1]) if daily_calories else None,
                "lowest_day": min(daily_calories.items(), key=lambda x: x[1]) if daily_calories else None
            }
        except Exception as e:
            log.warning("coach read failed: %s", type(e).__name__)
            return {"success": False, "error": "Não consegui ler esses dados agora"}
    
    # ==================== HYDRATION FUNCTIONS ====================
    
    @staticmethod
    def log_water(user_id, amount_ml) -> dict:
        """Registra água, com a mesma sequência, XP e avisos da tela de água."""
        amount = number(amount_ml, 1, 5000, 'a quantidade de água em ml', integer=True)
        _, total, goal = diary.log_water(uuid.UUID(user_id), amount)
        return {"success": True, "message": f"{amount} ml de água registrados!", "today_total_ml": total,
                "goal_ml": goal, "remaining_ml": max(0, goal - total)}

    @staticmethod
    def get_hydration_status(user_id: str) -> dict:
        """
        Status de hidratação do dia atual
        
        Args:
            user_id: ID do usuário
        """
        try:
            start, end = day_window(user_id)
            logs = HydrationLog.query.filter(
                HydrationLog.user_id == user_id,
                HydrationLog.logged_at >= start,
                HydrationLog.logged_at < end
            ).all()
            
            total = sum(log.amount_ml for log in logs)
            goal = water_goal(user_id)
            percentage = round((total / goal) * 100, 1) if goal > 0 else 0
            
            return {
                "success": True,
                "total_ml": total,
                "goal_ml": goal,
                "remaining_ml": max(0, goal - total),
                "percentage": percentage,
                "logs_today": len(logs)
            }
        except Exception as e:
            log.warning("coach read failed: %s", type(e).__name__)
            return {"success": False, "error": "Não consegui ler esses dados agora"}
    
    # ==================== WORKOUT FUNCTIONS ====================
    
    @staticmethod
    def start_workout_session(user_id, workout_day_id=None) -> dict:
        """Inicia o próximo treino da ficha (ou o dia pedido). Só existe um treino em andamento por vez."""
        owner = uuid.UUID(user_id)
        if workout_day_id:
            try:
                day_id = uuid.UUID(str(workout_day_id))
            except ValueError:
                return {"success": False, "error": "Treino não encontrado na ficha"}
        else:
            day, _ = next_workout(owner)
            if not day:
                return {"success": False, "error": "Nenhum plano de treino ativo encontrado"}
            day_id = day.id
        session, created = start_session(owner, day_id)
        if not session:
            return {"success": False, "error": "Treino não encontrado na ficha"}
        day = db.session.get(WorkoutDay, session.workout_day_id)
        if not created:
            return {"success": False, "error": f"Já existe um treino em andamento: {day.name}. É preciso concluir ou descartar esse antes."}
        return {"success": True, "message": f"Treino '{day.name}' iniciado!", "session_id": str(session.id),
                "workout_name": day.name, "exercises": [item.name for item in day.exercises]}

    @staticmethod
    def log_exercise_set(user_id, exercise_name, reps, weight_kg=None) -> dict:
        """Registra a próxima série de um exercício do treino em andamento."""
        owner = uuid.UUID(user_id)
        reps = number(reps, 1, 1000, 'as repetições', integer=True)
        weight = number(weight_kg, 0, 2000, 'a carga em kg', optional=True) or 0
        name = text(exercise_name, 255, 'o nome do exercício')
        session = WorkoutSession.query.filter_by(user_id=owner, status='in_progress').order_by(WorkoutSession.started_at.desc()).first()
        if not session:
            return {"success": False, "error": "Nenhum treino em andamento. Inicie um treino primeiro!"}
        exercise = Exercise.query.filter(
            Exercise.workout_day_id == session.workout_day_id, Exercise.removed_at.is_(None),
            Exercise.name.icontains(name, autoescape=True),
        ).order_by(Exercise.order).first()
        if not exercise:
            return {"success": False, "error": f"Exercício '{name}' não encontrado no treino atual"}

        done = {item.set_number for item in ExerciseLog.query.filter_by(workout_session_id=session.id, exercise_id=exercise.id)}
        set_number = next((n for n in range(1, (exercise.sets or 0) + 1) if n not in done), None)
        if set_number is None:
            return {"success": False, "error": f"As {exercise.sets} séries de {exercise.name} já estão registradas"}
        db.session.add(ExerciseLog(
            workout_session_id=session.id, exercise_id=exercise.id, exercise_library_id=exercise.exercise_library_id,
            user_id=owner, set_number=set_number, reps_done=reps, weight_used_kg=weight, completed=True))
        db.session.commit()
        return {"success": True, "message": f"Série {set_number} de {exercise.name} registrada!", "exercise": exercise.name,
                "set_number": set_number, "planned_sets": exercise.sets, "reps": reps, "weight_kg": weight}

    @staticmethod
    def get_workout_progress(user_id: str, days: int = 30) -> dict:
        """
        Retorna estatísticas de treino
        
        Args:
            user_id: ID do usuário
            days: Período em dias (padrão: 30)
        """
        try:
            days = number(days, 1, 366, 'o período em dias', integer=True)
            start, end = day_window(user_id, days)
            
            sessions = WorkoutSession.query.filter(
                WorkoutSession.user_id == user_id,
                WorkoutSession.status == 'completed',
                WorkoutSession.completed_at >= start
            ).all()
            
            total_sessions = len(sessions)
            total_duration = sum(s.total_duration_seconds or 0 for s in sessions)
            avg_duration = total_duration / total_sessions if total_sessions > 0 else 0
            
            # Calcular frequência semanal
            weekly_frequency = (total_sessions / days) * 7 if days > 0 else 0
            
            return {
                "success": True,
                "period_days": days,
                "total_workouts": total_sessions,
                "total_duration_minutes": round(total_duration / 60, 1),
                "average_duration_minutes": round(avg_duration / 60, 1),
                "weekly_frequency": round(weekly_frequency, 1)
            }
        except Exception as e:
            log.warning("coach read failed: %s", type(e).__name__)
            return {"success": False, "error": "Não consegui ler esses dados agora"}
    
    # ==================== METRICS FUNCTIONS ====================
    
    @staticmethod
    def log_body_metric(user_id, weight_kg, body_fat_percentage=None, muscle_mass_kg=None) -> dict:
        """Registra o peso (e, se informados, gordura e massa muscular) e atualiza o perfil."""
        owner = uuid.UUID(user_id)
        before = db.session.query(BodyMetric.weight_kg).filter(
            BodyMetric.user_id == owner, BodyMetric.weight_kg > 0).order_by(BodyMetric.recorded_at.desc()).first()
        metric = MetricsService.log_metric(owner, {
            'weight_kg': number(weight_kg, 30, 350, 'o peso'), 'body_fat_percentage': body_fat_percentage,
            'muscle_mass_kg': muscle_mass_kg})
        return {"success": True, "message": "Medidas registradas com sucesso!", "weight_kg": metric.weight_kg,
                "body_fat_percentage": metric.body_fat_percentage, "muscle_mass_kg": metric.muscle_mass_kg,
                "weight_change_kg": round(metric.weight_kg - before[0], 1) if before else None}

    @staticmethod
    def get_progress_report(user_id: str, days: int = 30) -> dict:
        """
        Relatório completo de progresso
        
        Args:
            user_id: ID do usuário
            days: Período em dias (padrão: 30)
        """
        try:
            days = number(days, 1, 366, 'o período em dias', integer=True)
            start, end = day_window(user_id, days)
            
            # Métricas corporais
            latest_metric = BodyMetric.query.filter(
                BodyMetric.user_id == user_id, BodyMetric.weight_kg > 0
            ).order_by(BodyMetric.recorded_at.desc()).first()
            
            oldest_metric = BodyMetric.query.filter(
                BodyMetric.user_id == user_id,
                BodyMetric.weight_kg > 0,
                BodyMetric.recorded_at >= start
            ).order_by(BodyMetric.recorded_at.asc()).first()
            
            weight_change = None
            if latest_metric and oldest_metric:
                weight_change = round(latest_metric.weight_kg - oldest_metric.weight_kg, 1)
            
            # Treinos
            workouts = WorkoutSession.query.filter(
                WorkoutSession.user_id == user_id,
                WorkoutSession.status == 'completed',
                WorkoutSession.completed_at >= start
            ).count()
            
            # Nutrição
            meals = Meal.query.filter(
                Meal.user_id == user_id,
                Meal.consumed_at >= start
            ).all()
            
            avg_calories = sum(m.calories or 0 for m in meals) / days if days > 0 else 0
            
            return {
                "success": True,
                "period_days": days,
                "body_metrics": {
                    "current_weight_kg": latest_metric.weight_kg if latest_metric else None,
                    "weight_change_kg": weight_change,
                    "body_fat_percentage": latest_metric.body_fat_percentage if latest_metric else None
                },
                "workouts": {
                    "total_completed": workouts,
                    "weekly_average": round((workouts / days) * 7, 1) if days > 0 else 0
                },
                "nutrition": {
                    "average_calories_per_day": round(avg_calories, 1),
                    "total_meals_logged": len(meals)
                }
            }
        except Exception as e:
            log.warning("coach read failed: %s", type(e).__name__)
            return {"success": False, "error": "Não consegui ler esses dados agora"}


# ==================== TOOL DECLARATIONS (OpenAI / OpenRouter format) ====================

def _tool(name, description, parameters):
    """Wraps a function schema in the OpenAI tool format."""
    return {
        "type": "function",
        "function": {"name": name, "description": description, "parameters": parameters},
    }


COACH_FUNCTION_DECLARATIONS = [
    _tool(
        name="log_meal",
        description="Registra uma refeição com informações nutricionais. IMPORTANTE: Quando o usuário mencionar um alimento (ex: 'comi uma banana'), você deve ESTIMAR automaticamente as calorias, proteínas, carboidratos e gorduras baseado no conhecimento nutricional padrão desse alimento e quantidade mencionada. Não peça ao usuário para fornecer esses valores. Faça a estimativa você mesmo e registre.",
        parameters=dict(
            type='object',
            properties={
                "name": dict(type='string', description="Nome da refeição ou alimento mencionado pelo usuário"),
                "calories": dict(type='integer', description="Calorias totais ESTIMADAS por você baseado no alimento e quantidade"),
                "protein": dict(type='integer', description="Proteína em gramas ESTIMADA por você"),
                "carbs": dict(type='integer', description="Carboidratos em gramas ESTIMADOS por você"),
                "fats": dict(type='integer', description="Gorduras em gramas ESTIMADAS por você")
            },
            required=["name", "calories", "protein", "carbs", "fats"]
        )
    ),
    _tool(
        name="get_nutrition_summary",
        description="Retorna resumo nutricional de um período. Use quando usuário perguntar sobre calorias, macros ou resumo do dia/semana.",
        parameters=dict(
            type='object',
            properties={
                "days": dict(type='integer', description="Número de dias (1=hoje, 7=semana)")
            }
        )
    ),
    _tool(
        name="get_calorie_breakdown",
        description="Análise detalhada de calorias por dia. Use para mostrar tendências de consumo.",
        parameters=dict(
            type='object',
            properties={
                "days": dict(type='integer', description="Número de dias para análise")
            }
        )
    ),
    _tool(
        name="log_water",
        description="Registra consumo de água. IMPORTANTE: Quando o usuário mencionar que bebeu água, você deve ESTIMAR automaticamente a quantidade em mililitros. Estimativas comuns: copo americano = 190ml, garrafa 500ml, copo 200ml, garrafa 1L = 1000ml, etc. Não peça ao usuário a quantidade em ml, estime você mesmo.",
        parameters=dict(
            type='object',
            properties={
                "amount_ml": dict(type='integer', description="Quantidade de água em mililitros ESTIMADA por você baseado no que o usuário mencionou")
            },
            required=["amount_ml"]
        )
    ),
    _tool(
        name="get_hydration_status",
        description="Retorna status de hidratação do dia atual.",
        parameters=dict(
            type='object',
            properties={}
        )
    ),
    _tool(
        name="start_workout_session",
        description="Inicia uma nova sessão de treino. Use quando usuário disser que vai começar a treinar. Sem workout_day_id, abre o próximo treino da ficha.",
        parameters=dict(
            type='object',
            properties={
                "workout_day_id": dict(type='string', description="ID do dia de treino (opcional)")
            }
        )
    ),
    _tool(
        name="log_exercise_set",
        description="Registra uma série de exercício. Use quando usuário disser que fez X repetições de um exercício.",
        parameters=dict(
            type='object',
            properties={
                "exercise_name": dict(type='string', description="Nome do exercício"),
                "reps": dict(type='integer', description="Número de repetições"),
                "weight_kg": dict(type='number', description="Carga em kg (opcional)")
            },
            required=["exercise_name", "reps"]
        )
    ),
    _tool(
        name="get_workout_progress",
        description="Estatísticas de treino (frequência, volume).",
        parameters=dict(
            type='object',
            properties={
                "days": dict(type='integer', description="Período em dias")
            }
        )
    ),
    _tool(
        name="log_body_metric",
        description="Registra medidas corporais (peso, gordura). Use quando usuário informar novo peso.",
        parameters=dict(
            type='object',
            properties={
                "weight_kg": dict(type='number', description="Peso em kg"),
                "body_fat_percentage": dict(type='number', description="% de gordura (opcional)"),
                "muscle_mass_kg": dict(type='number', description="Massa muscular kg (opcional)")
            },
            required=["weight_kg"]
        )
    ),
    _tool(
        name="get_progress_report",
        description="Relatório geral de progresso (peso, treinos, dieta).",
        parameters=dict(
            type='object',
            properties={
                "days": dict(type='integer', description="Período em dias")
            }
        )
    )
]

