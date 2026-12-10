"""Direct messages: one private thread per pair of people.

Anyone whose community profile you can see can be messaged; blocking (either way) hides the
thread and stops new messages. Delivery is polling + push, no websockets.
"""
import logging
from datetime import datetime

from flask import Blueprint, jsonify, request
from flask_jwt_extended import jwt_required
from sqlalchemy import and_, func, or_
from sqlalchemy.exc import IntegrityError

from app.shared.extensions import db, limiter
from app.shared.utils.timezone import now_cuiaba
from app.modules.identity.domain.models import User
from app.modules.community.application import graph, serializers
from app.modules.community.application.serializers import iso
from app.modules.community.domain.models import DirectMessage, DirectThread
from app.modules.community.interface.common import body, clean_text, fail, me

log = logging.getLogger(__name__)
messages_bp = Blueprint('community_messages', __name__)

PAGE = 50
MAX_TEXT = 2000


def _pair(a, b):
    return (a, b) if str(a) < str(b) else (b, a)


def _active_user(user_id):
    user = db.session.get(User, user_id)
    return user if user and user.is_active and not user.deleted_at else None


def _can_message(uid, other):
    return other != uid and _active_user(other) is not None and not graph.is_blocked(uid, other) and graph.can_see_profile(uid, other)


def _thread_for(uid, thread_id):
    """The thread if `uid` is in it, else None."""
    tid = graph.parse_uuid(thread_id)
    thread = db.session.get(DirectThread, tid) if tid else None
    return thread if thread and uid in (thread.user_a, thread.user_b) else None


def _message_json(m):
    return {'id': str(m.id), 'thread_id': str(m.thread_id), 'sender_id': str(m.sender_id), 'text': m.text, 'created_at': iso(m.created_at)}


def _unread_counts(uid, threads):
    """{thread_id: messages from the other person after my read mark}."""
    if not threads:
        return {}
    clauses = []
    for t in threads:
        read = t.read_at(uid)
        cond = and_(DirectMessage.thread_id == t.id, DirectMessage.sender_id != uid)
        clauses.append(and_(cond, DirectMessage.created_at > read) if read else cond)
    rows = db.session.query(DirectMessage.thread_id, func.count(DirectMessage.id)).filter(or_(*clauses)).group_by(DirectMessage.thread_id).all()
    return dict(rows)


def _thread_json(uid, thread, users, last=None, unread=0, can_send=None):
    other = thread.other(uid)
    return {
        'id': str(thread.id),
        'user': users.get(other) or serializers.unknown_user(other),
        'last_message': _message_json(last) if last else None,
        'last_message_at': iso(thread.last_message_at),
        'unread': unread,
        'can_send': _can_message(uid, other) if can_send is None else can_send,
    }


@messages_bp.route('/messages/threads', methods=['GET'])
@jwt_required()
def list_threads():
    uid = me()
    blocked = graph.blocked_ids(uid)
    threads = DirectThread.query.filter(
        or_(DirectThread.user_a == uid, DirectThread.user_b == uid),
        DirectThread.last_message_at.isnot(None),
    ).order_by(DirectThread.last_message_at.desc()).limit(100).all()
    threads = [t for t in threads if t.other(uid) not in blocked]
    users = serializers.users_by_id(t.other(uid) for t in threads)
    # Last message per thread: newest row for each thread id.
    last = {}
    if threads:
        newest = db.session.query(DirectMessage.thread_id, func.max(DirectMessage.created_at).label('at')).filter(
            DirectMessage.thread_id.in_([t.id for t in threads])).group_by(DirectMessage.thread_id).subquery()
        for m in DirectMessage.query.join(newest, and_(DirectMessage.thread_id == newest.c.thread_id, DirectMessage.created_at == newest.c.at)).all():
            last[m.thread_id] = m
    unread = _unread_counts(uid, threads)
    return jsonify([_thread_json(uid, t, users, last.get(t.id), unread.get(t.id, 0), can_send=True) for t in threads]), 200


@messages_bp.route('/messages/unread', methods=['GET'])
@jwt_required()
def unread_count():
    """Number of conversations with unread messages (the badge)."""
    uid = me()
    blocked = graph.blocked_ids(uid)
    threads = [t for t in DirectThread.query.filter(or_(DirectThread.user_a == uid, DirectThread.user_b == uid), DirectThread.last_message_at.isnot(None)).all()
               if t.other(uid) not in blocked and (not t.read_at(uid) or t.last_message_at > t.read_at(uid))]
    return jsonify({'threads': sum(1 for n in _unread_counts(uid, threads).values() if n)}), 200


@messages_bp.route('/messages/threads', methods=['POST'])
@jwt_required()
@limiter.limit('60 per hour')
def open_thread():
    """Get or create the conversation with `user_id`."""
    uid = me()
    other = graph.parse_uuid(body().get('user_id'))
    if not other or not _can_message(uid, other):
        return fail('Não é possível conversar com esta pessoa.', 403 if other and other != uid else 404)
    a, b = _pair(uid, other)
    thread = DirectThread.query.filter_by(user_a=a, user_b=b).first()
    if not thread:
        thread = DirectThread(user_a=a, user_b=b)
        db.session.add(thread)
        try:
            db.session.commit()
        except IntegrityError:  # created by a concurrent request
            db.session.rollback()
            thread = DirectThread.query.filter_by(user_a=a, user_b=b).first()
    users = serializers.users_by_id([other])
    return jsonify(_thread_json(uid, thread, users)), 200


@messages_bp.route('/messages/threads/<thread_id>', methods=['GET'])
@jwt_required()
def get_thread(thread_id):
    uid = me()
    thread = _thread_for(uid, thread_id)
    if not thread or graph.is_blocked(uid, thread.other(uid)):
        return fail('Conversa não encontrada.', 404)
    users = serializers.users_by_id([thread.other(uid)])
    return jsonify(_thread_json(uid, thread, users)), 200


@messages_bp.route('/messages/threads/<thread_id>/messages', methods=['GET'])
@jwt_required()
def list_messages(thread_id):
    """Oldest first. `before` (ISO) pages back; `after` (ISO) fetches only new messages (polling)."""
    uid = me()
    thread = _thread_for(uid, thread_id)
    if not thread or graph.is_blocked(uid, thread.other(uid)):
        return fail('Conversa não encontrada.', 404)
    q = DirectMessage.query.filter(DirectMessage.thread_id == thread.id)
    for key, op in (('before', '__lt__'), ('after', '__gt__')):
        raw = request.args.get(key)
        if raw:
            try:
                q = q.filter(getattr(DirectMessage.created_at, op)(datetime.fromisoformat(raw)))
            except ValueError:
                return fail('Data inválida.')
    if request.args.get('after'):
        rows = q.order_by(DirectMessage.created_at.asc()).limit(PAGE * 4).all()
    else:
        rows = list(reversed(q.order_by(DirectMessage.created_at.desc()).limit(PAGE).all()))
    return jsonify({'messages': [_message_json(m) for m in rows], 'has_more': len(rows) == PAGE and not request.args.get('after')}), 200


@messages_bp.route('/messages/threads/<thread_id>/messages', methods=['POST'])
@jwt_required()
@limiter.limit('30 per minute')
def send_message(thread_id):
    uid = me()
    thread = _thread_for(uid, thread_id)
    if not thread:
        return fail('Conversa não encontrada.', 404)
    other = thread.other(uid)
    if not _can_message(uid, other):
        return fail('Não é possível enviar mensagens para esta pessoa.', 403)
    text, error = clean_text(body().get('text'), MAX_TEXT, 'Mensagem')
    if error:
        return fail(error)
    now = now_cuiaba()
    message = DirectMessage(thread_id=thread.id, sender_id=uid, text=text, created_at=now)
    db.session.add(message)
    thread.last_message_at = now
    thread.mark_read(uid, now)
    db.session.commit()
    _push(uid, other, thread, text)
    return jsonify(_message_json(message)), 201


@messages_bp.route('/messages/threads/<thread_id>/read', methods=['POST'])
@jwt_required()
def mark_read(thread_id):
    uid = me()
    thread = _thread_for(uid, thread_id)
    if not thread:
        return fail('Conversa não encontrada.', 404)
    thread.mark_read(uid, now_cuiaba())
    db.session.commit()
    return jsonify({'ok': True}), 200


def _push(sender_id, recipient_id, thread, text):
    """Push only (no entry in the notifications list): one collapsed alert per conversation."""
    try:
        from app.modules.communication.application import push_service
        sender = db.session.get(User, sender_id)
        preview = text if len(text) <= 140 else text[:137] + '…'
        push_service.send_to_user(recipient_id, sender.name if sender else 'Nova mensagem', preview,
                                  {'type': 'social', 'link_type': 'community_chat', 'link_id': str(thread.id)},
                                  channel='default', collapse_id=f'dm-{thread.id}')
    except Exception as exc:  # noqa: BLE001 - the message is already saved
        log.warning('dm push failed: %s', exc)
        db.session.rollback()
