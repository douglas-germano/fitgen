from flask import Blueprint, current_app, request, jsonify
from flask_jwt_extended import jwt_required, get_jwt_identity
from app.modules.coach.domain.chat_message import ChatMessage
from app.modules.coach.application.coach_ai_service import CoachAIService
from app.modules.coach.application.coach_context_service import CoachContextService
from app.shared.extensions import ai_limit, db, release_db_connection
from app.shared.utils.timezone import iso_app_clock, now_cuiaba
from app.shared.validation import text

chat_bp = Blueprint('chat', __name__)

MAX_MESSAGE = 2000

@chat_bp.route('', methods=['POST'])
@jwt_required()
@ai_limit('chat', '30 per hour;100 per day')
def send_message():
    """
    Envia mensagem para o coach virtual
    
    Body: { message: string }
    Response: { answer: string, actions: string[], tokens_used: int, response_time_ms: int }
    """
    user_id = get_jwt_identity()
    data = request.get_json(silent=True)
    try:
        message = text(data.get('message') if isinstance(data, dict) else None, MAX_MESSAGE, 'sua mensagem')
    except ValueError as error:
        return jsonify({"msg": str(error)}), 400
    
    try:
        # 1. Coleta contexto do usuário
        context = CoachContextService.get_user_context(user_id)
        
        if "error" in context:
            return jsonify({"msg": context["error"]}), 404
        
        # 2. Busca histórico recente (últimas 10 mensagens)
        history = ChatMessage.query.filter_by(
            user_id=user_id
        ).order_by(ChatMessage.created_at.desc()).limit(10).all()
        
        history_list = [
            {"role": msg.role, "content": msg.content}
            for msg in reversed(history)  # Ordem cronológica
        ]
        
        # 3. Envia para o LLM (OpenRouter), sem segurar conexão do banco enquanto espera
        release_db_connection()
        result = CoachAIService.chat(context, history_list, message)
        
        if "error" in result:
            # Not saved: an apology in the history would be read back to the model as something it said.
            return jsonify({"msg": result["response"], "actions": result.get("actions", [])}), 503
        
        # 4. Salva mensagens no banco
        user_msg = ChatMessage(
            user_id=user_id,
            role='user',
            content=message,
            created_at=now_cuiaba()
        )
        db.session.add(user_msg)
        
        coach_msg = ChatMessage(
            user_id=user_id,
            role='model',
            content=result['response'],
            tokens_used=result.get('tokens_used'),
            response_time_ms=result.get('response_time_ms'),
            created_at=now_cuiaba()
        )
        db.session.add(coach_msg)
        db.session.commit()
        
        return jsonify({
            "answer": result['response'],
            "actions": result.get('actions', []),
            "tokens_used": result.get('tokens_used'),
            "response_time_ms": result.get('response_time_ms')
        }), 200
        
    except Exception:  # noqa: BLE001
        db.session.rollback()
        current_app.logger.exception('chat failed')
        return jsonify({"msg": "Não consegui responder agora. Tente de novo em instantes."}), 500

@chat_bp.route('/history', methods=['GET'])
@jwt_required()
def get_history():
    """Retorna histórico de chat do usuário"""
    user_id = get_jwt_identity()
    limit = max(1, min(request.args.get('limit', 50, type=int), 200))
    
    messages = ChatMessage.query.filter_by(
        user_id=user_id
    ).order_by(ChatMessage.created_at.desc()).limit(limit).all()
    
    return jsonify([
        {
            "id": msg.id,
            "role": msg.role,
            "content": msg.content,
            "created_at": iso_app_clock(msg.created_at)
        }
        for msg in reversed(messages)  # Ordem cronológica
    ]), 200

@chat_bp.route('/clear', methods=['DELETE'])
@jwt_required()
def clear_history():
    """Limpa histórico de chat do usuário"""
    user_id = get_jwt_identity()
    
    ChatMessage.query.filter_by(user_id=user_id).delete()
    db.session.commit()
    
    return jsonify({"msg": "History cleared"}), 200
