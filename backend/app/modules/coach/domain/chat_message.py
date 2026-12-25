from sqlalchemy.dialects.postgresql import UUID
from app.shared.extensions import db
from app.shared.utils.timezone import now_cuiaba
import uuid

class ChatMessage(db.Model):
    __tablename__ = 'chat_messages'
    
    id = db.Column(db.String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    user_id = db.Column(UUID(as_uuid=False), db.ForeignKey('users.id', ondelete='CASCADE'), nullable=False)
    role = db.Column(db.String(20), nullable=False)  # 'user' ou 'model'
    content = db.Column(db.Text, nullable=False)
    
    # Metadados
    tokens_used = db.Column(db.Integer)
    response_time_ms = db.Column(db.Integer)
    
    created_at = db.Column(db.DateTime, default=now_cuiaba)
    
    user = db.relationship('User', backref='chat_messages')
