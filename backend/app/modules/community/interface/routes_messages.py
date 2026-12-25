"""Chat: private conversations between two people and one conversation per club.

Direct: anyone whose community profile you can see can be messaged; blocking (either way) hides the
thread and stops new messages. Club: every member takes part; messages from people you blocked are
hidden. Messages carry text and/or one photo and can get one emoji reaction per person.
Delivery is polling + push, no websockets.
"""
import logging
import threading
import uuid
from datetime import datetime

from flask import Blueprint, current_app, jsonify, request
from flask_jwt_extended import jwt_required
from sqlalchemy import and_, func, or_
from sqlalchemy.exc import IntegrityError

from app.shared import images, storage
from app.shared.extensions import db, limiter
from app.shared.utils.timezone import now_cuiaba, to_app_clock
from app.modules.identity.domain.models import User
from app.modules.community.application import graph, moderation, serializers
from app.modules.community.application.serializers import iso
from app.modules.community.domain.models import (
    MESSAGE_REACTIONS, CommunityGroup, DirectMessage, DirectRead, DirectReaction, DirectThread, GroupMember,
)
from app.modules.community.interface.common import body, clean_text, fail, me

log = logging.getLogger(__name__)
messages_bp = Blueprint('community_messages', __name__)

PAGE = 50
MAX_TEXT = 2000
MAX_IMAGE_BYTES = 10 * 1024 * 1024


# ---------- Access ----------

def _pair(a, b):
    return (a, b) if str(a) < str(b) else (b, a)


def _active_user(user_id):
    user = db.session.get(User, user_id)
    return user if user and user.is_active and not user.deleted_at else None


def _can_message(uid, other):
    return other is not None and other != uid and _active_user(other) is not None \
        and not graph.is_blocked(uid, other) and graph.can_see_profile(uid, other)


def _is_member(uid, thread):
    if thread.is_group:
        return graph.membership(thread.group_id, uid) is not None
    return uid in (thread.user_a, thread.user_b)


def _can_send(uid, thread):
    return _is_member(uid, thread) if thread.is_group else _can_message(uid, thread.other(uid))


def _thread_for(uid, thread_id):
    """The thread if `uid` takes part and it isn't a direct chat with someone blocked, else None."""
    tid = graph.parse_uuid(thread_id)
    thread = db.session.get(DirectThread, tid) if tid else None
    if not thread or not _is_member(uid, thread):
        return None
    if not thread.is_group and graph.is_blocked(uid, thread.other(uid)):
        return None
    return thread


def _read_at(uid, thread):
    if thread.is_group:
        row = db.session.get(DirectRead, (thread.id, uid))
        return row.read_at if row else None
    return thread.a_read_at if thread.user_a == uid else thread.b_read_at


def _mark_read(uid, thread, when):
    if thread.is_group:
        row = db.session.get(DirectRead, (thread.id, uid))
        if row:
            row.read_at = when
        else:
            db.session.add(DirectRead(thread_id=thread.id, user_id=uid, read_at=when))
    elif thread.user_a == uid:
        thread.a_read_at = when
    else:
        thread.b_read_at = when


def _visible(query, uid):
    """Visible messages, without the ones from people blocked in either direction."""
    query = query.filter(DirectMessage.status == 'visible')
    blocked = graph.blocked_ids(uid)
    return query.filter(DirectMessage.sender_id.notin_(blocked)) if blocked else query


# ---------- JSON ----------

def _messages_json(items, uid):
    if not items:
        return []
    ids = [m.id for m in items]
    users = serializers.users_by_id(m.sender_id for m in items)
    counts, mine = {}, {}
    for mid, emoji, n in db.session.query(DirectReaction.message_id, DirectReaction.emoji, func.count(DirectReaction.id)).filter(
            DirectReaction.message_id.in_(ids)).group_by(DirectReaction.message_id, DirectReaction.emoji).all():
        counts.setdefault(mid, []).append((emoji, n))
    for mid, emoji in db.session.query(DirectReaction.message_id, DirectReaction.emoji).filter(
            DirectReaction.message_id.in_(ids), DirectReaction.user_id == uid).all():
        mine[mid] = emoji
    return [{
        'id': str(m.id), 'thread_id': str(m.thread_id), 'sender_id': str(m.sender_id),
        'sender': users.get(m.sender_id) or serializers.unknown_user(m.sender_id),
        'text': m.text, 'has_image': bool(m.image_path), 'created_at': iso(m.created_at),
        'reactions': [{'emoji': e, 'count': n, 'mine': mine.get(m.id) == e} for e, n in sorted(counts.get(m.id, []), key=lambda x: -x[1])],
        'my_reaction': mine.get(m.id),
    } for m in items]


def _group_card(group):
    return {'id': str(group.id), 'name': group.name, 'profile_picture': group.profile_picture, 'member_count': len(group.members)} if group else None


def _thread_json(uid, thread, users=None, groups=None, last=None, unread=0, can_send=None):
    users = users or {}
    data = {
        'id': str(thread.id),
        'kind': 'group' if thread.is_group else 'direct',
        'user': None, 'group': None,
        'last_message': _messages_json([last], uid)[0] if last else None,
        'last_message_at': iso(thread.last_message_at),
        'unread': unread,
        'can_send': _can_send(uid, thread) if can_send is None else can_send,
        'other_read_at': None,
    }
    if thread.is_group:
        group = (groups or {}).get(thread.group_id) or db.session.get(CommunityGroup, thread.group_id)
        data['group'] = _group_card(group)
    else:
        other = thread.other(uid)
        if other not in users:
            users = {**users, **serializers.users_by_id([other])}
        data['user'] = users.get(other) or serializers.unknown_user(other)
        data['other_read_at'] = iso(_read_at(other, thread))
    return data


def _unread_counts(uid, threads):
    """{thread_id: visible messages from others after my read mark}."""
    if not threads:
        return {}
    clauses = []
    for t in threads:
        read = _read_at(uid, t)
        cond = and_(DirectMessage.thread_id == t.id, DirectMessage.sender_id != uid)
        clauses.append(and_(cond, DirectMessage.created_at > read) if read else cond)
    q = _visible(db.session.query(DirectMessage.thread_id, func.count(DirectMessage.id)).filter(or_(*clauses)), uid)
    return dict(q.group_by(DirectMessage.thread_id).all())


def _my_threads(uid):
    """Conversations with at least one message: direct (not blocked) and my clubs'."""
    blocked = graph.blocked_ids(uid)
    my_groups = graph.group_ids(uid)
    cond = or_(DirectThread.user_a == uid, DirectThread.user_b == uid)
    if my_groups:
        cond = or_(cond, DirectThread.group_id.in_(my_groups))
    threads = DirectThread.query.filter(cond, DirectThread.last_message_at.isnot(None)).order_by(DirectThread.last_message_at.desc()).limit(100).all()
    return [t for t in threads if t.is_group or t.other(uid) not in blocked]


# ---------- Threads ----------

@messages_bp.route('/messages/threads', methods=['GET'])
@jwt_required()
def list_threads():
    uid = me()
    threads = _my_threads(uid)
    users = serializers.users_by_id(t.other(uid) for t in threads if not t.is_group)
    group_ids = [t.group_id for t in threads if t.is_group]
    groups = {g.id: g for g in CommunityGroup.query.filter(CommunityGroup.id.in_(group_ids)).all()} if group_ids else {}
    last = {}
    if threads:
        newest = _visible(db.session.query(DirectMessage.thread_id, func.max(DirectMessage.created_at).label('at')).filter(
            DirectMessage.thread_id.in_([t.id for t in threads])), uid).group_by(DirectMessage.thread_id).subquery()
        for m in DirectMessage.query.join(newest, and_(DirectMessage.thread_id == newest.c.thread_id, DirectMessage.created_at == newest.c.at)).all():
            last[m.thread_id] = m
    unread = _unread_counts(uid, threads)
    return jsonify([_thread_json(uid, t, users, groups, last.get(t.id), unread.get(t.id, 0), can_send=True)
                    for t in threads if t.id in last]), 200


@messages_bp.route('/messages/unread', methods=['GET'])
@jwt_required()
def unread_count():
    """Number of conversations with unread messages (the badge)."""
    uid = me()
    threads = [t for t in _my_threads(uid) if not _read_at(uid, t) or t.last_message_at > _read_at(uid, t)]
    return jsonify({'threads': sum(1 for n in _unread_counts(uid, threads).values() if n)}), 200


@messages_bp.route('/messages/threads', methods=['POST'])
@jwt_required()
@limiter.limit('60 per hour')
def open_thread():
    """Get or create the direct conversation with `user_id`."""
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
    return jsonify(_thread_json(uid, thread)), 200


@messages_bp.route('/groups/<group_id>/chat', methods=['GET'])
@jwt_required()
def open_group_chat(group_id):
    """Get or create the club's conversation (members only)."""
    uid = me()
    gid = graph.parse_uuid(group_id)
    if not gid or not graph.membership(gid, uid):
        return fail('Você não participa desse clube.', 403)
    thread = DirectThread.query.filter_by(group_id=gid).first()
    if not thread:
        thread = DirectThread(group_id=gid)
        db.session.add(thread)
        try:
            db.session.commit()
        except IntegrityError:
            db.session.rollback()
            thread = DirectThread.query.filter_by(group_id=gid).first()
    return jsonify(_thread_json(uid, thread)), 200


@messages_bp.route('/messages/threads/<thread_id>', methods=['GET'])
@jwt_required()
def get_thread(thread_id):
    uid = me()
    thread = _thread_for(uid, thread_id)
    if not thread:
        return fail('Conversa não encontrada.', 404)
    return jsonify(_thread_json(uid, thread)), 200


# ---------- Messages ----------

@messages_bp.route('/messages/threads/<thread_id>/messages', methods=['GET'])
@jwt_required()
def list_messages(thread_id):
    """Oldest first. `before` (ISO) pages back; `after` (ISO) fetches only new messages (polling)."""
    uid = me()
    thread = _thread_for(uid, thread_id)
    if not thread:
        return fail('Conversa não encontrada.', 404)
    q = _visible(DirectMessage.query.filter(DirectMessage.thread_id == thread.id), uid)
    for key, op in (('before', '__lt__'), ('after', '__gt__')):
        raw = request.args.get(key)
        if raw:
            try:
                q = q.filter(getattr(DirectMessage.created_at, op)(to_app_clock(datetime.fromisoformat(raw))))
            except ValueError:
                return fail('Data inválida.')
    if request.args.get('after'):
        rows = q.order_by(DirectMessage.created_at.asc()).limit(PAGE * 4).all()
    else:
        rows = list(reversed(q.order_by(DirectMessage.created_at.desc()).limit(PAGE).all()))
    other_read = None if thread.is_group else iso(_read_at(thread.other(uid), thread))
    return jsonify({'messages': _messages_json(rows, uid), 'has_more': len(rows) == PAGE and not request.args.get('after'),
                    'other_read_at': other_read}), 200


def _image_from_request():
    """(jpeg_bytes | None, error | None) from the optional `file` upload."""
    upload = request.files.get('file')
    if not upload:
        return None, None
    data = upload.read(MAX_IMAGE_BYTES + 1)
    if not data:
        return None, 'A imagem está vazia.'
    if len(data) > MAX_IMAGE_BYTES:
        return None, 'A imagem é muito grande. Use uma de até 10 MB.'
    try:
        jpeg, _, _ = images.chat_photo(data)
    except images.ImageError as exc:
        return None, str(exc)
    return jpeg, None


@messages_bp.route('/messages/threads/<thread_id>/messages', methods=['POST'])
@jwt_required()
@limiter.limit('30 per minute')
def send_message(thread_id):
    """Text and/or one photo (multipart `file`)."""
    uid = me()
    thread = _thread_for(uid, thread_id)
    if not thread:
        return fail('Conversa não encontrada.', 404)
    if not _can_send(uid, thread):
        return fail('Não é possível enviar mensagens nesta conversa.', 403)
    form = request.form if request.files or request.form else body()
    text, error = clean_text(form.get('text'), MAX_TEXT, 'Mensagem', required=False)
    if error:
        return fail(error)
    photo, error = _image_from_request()
    if error:
        return fail(error)
    if not text and not photo:
        return fail('Escreva uma mensagem ou escolha uma foto.')
    if text:
        ok, reason = moderation.check_text_local(text)
        if not ok:
            return fail(reason, 422)
    image_path = None
    if photo:
        ok, reason = moderation.check_image(photo, 'image/jpeg')
        if not ok:
            return fail(reason, 422)
        try:
            image_path = storage.save('messages', f'{uuid.uuid4().hex}.jpg', photo, 'jpg')
        except storage.StorageError as exc:
            return fail(str(exc), 503)
    now = now_cuiaba()
    message = DirectMessage(thread_id=thread.id, sender_id=uid, text=text, image_path=image_path, created_at=now)
    db.session.add(message)
    thread.last_message_at = now
    _mark_read(uid, thread, now)
    db.session.commit()
    _push(uid, thread, text or '📷 Foto')
    return jsonify(_messages_json([message], uid)[0]), 201


def _message_for(uid, message_id):
    mid = graph.parse_uuid(message_id)
    message = db.session.get(DirectMessage, mid) if mid else None
    if not message or message.status != 'visible' or not _thread_for(uid, message.thread_id):
        return None
    return message


@messages_bp.route('/messages/<message_id>', methods=['DELETE'])
@jwt_required()
def delete_message(message_id):
    """The sender removes their own message for everyone."""
    uid = me()
    message = _message_for(uid, message_id)
    if not message:
        return fail('Mensagem não encontrada.', 404)
    if message.sender_id != uid:
        return fail('Você só pode apagar suas mensagens.', 403)
    if message.image_path:
        storage.remove('messages', message.image_path)
    db.session.delete(message)
    db.session.commit()
    return jsonify({'msg': 'Mensagem apagada.'}), 200


@messages_bp.route('/messages/<message_id>/image', methods=['GET'])
@jwt_required()
def message_image(message_id):
    message = _message_for(me(), message_id)
    if not message or not message.image_path:
        return fail('Foto não encontrada.', 404)
    payload = storage.image_payload('messages', message.image_path)
    if payload is None:
        return fail('Foto não encontrada.', 404)
    response = jsonify(payload)
    response.headers['Cache-Control'] = 'no-store'
    return response


@messages_bp.route('/messages/<message_id>/reaction', methods=['PUT', 'DELETE'])
@jwt_required()
@limiter.limit('120 per hour')
def react_message(message_id):
    """One emoji per person per message; PUT replaces it, DELETE removes it."""
    uid = me()
    message = _message_for(uid, message_id)
    if not message:
        return fail('Mensagem não encontrada.', 404)
    existing = DirectReaction.query.filter_by(message_id=message.id, user_id=uid).first()
    if request.method == 'DELETE':
        if existing:
            db.session.delete(existing)
            db.session.commit()
    else:
        emoji = body().get('emoji')
        if emoji not in MESSAGE_REACTIONS:
            return fail('Reação inválida.')
        if existing:
            existing.emoji = emoji
        else:
            db.session.add(DirectReaction(message_id=message.id, user_id=uid, emoji=emoji))
        try:
            db.session.commit()
        except IntegrityError:
            db.session.rollback()
    return jsonify(_messages_json([message], uid)[0]), 200


@messages_bp.route('/messages/threads/<thread_id>/read', methods=['POST'])
@jwt_required()
def mark_read(thread_id):
    uid = me()
    thread = _thread_for(uid, thread_id)
    if not thread:
        return fail('Conversa não encontrada.', 404)
    _mark_read(uid, thread, now_cuiaba())
    db.session.commit()
    return jsonify({'ok': True}), 200


def _push(sender_id, thread, preview):
    """Alerts the others after the reply is sent: a big club must not hold up whoever wrote."""
    app, thread_id = current_app._get_current_object(), thread.id
    if app.testing:
        return _push_now(sender_id, thread, preview)

    def run():
        with app.app_context():
            row = db.session.get(DirectThread, thread_id)
            if row:
                _push_now(sender_id, row, preview)
    threading.Thread(target=run, name='chat-push', daemon=True).start()


def _push_now(sender_id, thread, preview):
    """Push only (no entry in the notifications list): one collapsed alert per conversation."""
    try:
        from app.modules.communication.application import push_service
        sender = db.session.get(User, sender_id)
        name = sender.name if sender else 'Nova mensagem'
        preview = preview if len(preview) <= 140 else preview[:137] + '…'
        data = {'type': 'social', 'link_type': 'community_chat', 'link_id': str(thread.id)}
        if thread.is_group:
            group = db.session.get(CommunityGroup, thread.group_id)
            members = [m.user_id for m in GroupMember.query.filter_by(group_id=thread.group_id).all() if m.user_id != sender_id]
            blocked = graph.blocked_ids(sender_id)
            for member in members:
                if member not in blocked:
                    push_service.send_to_user(member, group.name if group else 'Clube', f'{name.split(" ")[0]}: {preview}', data,
                                              channel='default', collapse_id=f'dm-{thread.id}')
        else:
            push_service.send_to_user(thread.other(sender_id), name, preview, data, channel='default', collapse_id=f'dm-{thread.id}')
    except Exception as exc:  # noqa: BLE001 - the message is already saved
        log.warning('chat push failed: %s', exc)
        db.session.rollback()
