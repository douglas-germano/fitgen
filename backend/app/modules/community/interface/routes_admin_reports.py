"""Admin panel: what people reported in the community, and what to do about it. Mounted at /api/admin/reports."""
from flask import Blueprint, jsonify, request
from sqlalchemy import func

from app.modules.community.application import graph
from app.modules.community.domain.models import Activity, Comment, DirectMessage, Report
from app.modules.community.interface.common import body, fail
from app.modules.community.interface.routes_admin import _admin, _people, require_admin
from app.modules.identity.domain.audit_log import AuditLog
from app.shared import storage
from app.shared.extensions import db

reports_admin_bp = Blueprint('reports_admin', __name__)
reports_admin_bp.before_request(require_admin)

CONTENT = {'activity': (Activity, 'user_id'), 'comment': (Comment, 'user_id'), 'message': (DirectMessage, 'sender_id')}
IMAGES = {'activity': 'posts', 'message': 'messages'}


def _targets(rows):
    """{(type, id): content row} for the reported posts, comments and messages."""
    found = {}
    for kind, (model, _) in CONTENT.items():
        ids = [r.target_id for r in rows if r.target_type == kind]
        for item in model.query.filter(model.id.in_(ids)).all() if ids else []:
            found[(kind, item.id)] = item
    return found


@reports_admin_bp.route('', methods=['GET'])
def list_reports():
    """One row per reported item, with every reason given for it."""
    page = max(request.args.get('page', 1, type=int), 1)
    per_page = min(max(request.args.get('per_page', 20, type=int), 1), 100)
    status = 'resolved' if request.args.get('status') == 'resolved' else 'open'
    grouped = (db.session.query(Report.target_type, Report.target_id, func.count(Report.id).label('n'),
                                func.max(Report.created_at).label('last'))
               .filter(Report.status == status).group_by(Report.target_type, Report.target_id)
               .order_by(func.count(Report.id).desc(), func.max(Report.created_at).desc(), Report.target_id))
    result = grouped.paginate(page=page, per_page=per_page, error_out=False)
    rows = result.items
    targets = _targets(rows)
    reports = Report.query.filter(Report.status == status, Report.target_id.in_([r.target_id for r in rows])).order_by(
        Report.created_at).all() if rows else []
    authors = {(r.target_type, r.target_id): r.target_id if r.target_type == 'user'
               else getattr(targets.get((r.target_type, r.target_id)), CONTENT[r.target_type][1], None) for r in rows}
    people = _people([*authors.values(), *(r.reporter_id for r in reports)])
    items = []
    for row in rows:
        key = (row.target_type, row.target_id)
        target = targets.get(key)
        author = authors[key]
        items.append({
            'target_type': row.target_type, 'target_id': str(row.target_id), 'count': row.n,
            'last_at': row.last.isoformat(),
            'author': people.get(author),
            'text': getattr(target, 'text', None),
            'has_image': bool(getattr(target, 'image_path', None)),
            'content_status': 'user' if row.target_type == 'user' else target.status if target else 'removed',
            'reports': [{'reason': r.reason, 'reporter': people.get(r.reporter_id), 'created_at': r.created_at.isoformat()}
                        for r in reports if (r.target_type, r.target_id) == key],
        })
    open_items = db.session.query(Report.target_type, Report.target_id).filter(Report.status == 'open').distinct().count()
    return jsonify({'items': items, 'open': open_items, 'pages': result.pages, 'total': result.total, 'current_page': page}), 200


def _reported(kind, target_id):
    """The id, only if someone did report it: private messages nobody reported stay private."""
    tid = graph.parse_uuid(target_id)
    known = tid and Report.query.filter_by(target_type=kind, target_id=tid).first()
    return tid if known else None


@reports_admin_bp.route('/<kind>/<target_id>/image', methods=['GET'])
def report_image(kind, target_id):
    tid = _reported(kind, target_id)
    item = db.session.get(CONTENT[kind][0], tid) if tid and kind in IMAGES else None
    payload = storage.image_payload(IMAGES[kind], item.image_path) if item and item.image_path else None
    if not payload:
        return fail('Sem foto.', 404)
    response = jsonify(payload)
    response.headers['Cache-Control'] = 'no-store'
    return response


@reports_admin_bp.route('/<kind>/<target_id>', methods=['PUT'])
def resolve(kind, target_id):
    """action: 'hide' takes the content off the app, 'keep' leaves (or puts) it back. Both close the reports."""
    action = body().get('action')
    tid = _reported(kind, target_id)
    if not tid or action not in ('hide', 'keep'):
        return fail('Denúncia não encontrada.', 404)
    if kind == 'user':
        if action == 'hide':
            return fail('Para suspender a pessoa, use a tela de Usuários.')
    else:
        item = db.session.get(CONTENT[kind][0], tid)
        if item:
            item.status = 'hidden' if action == 'hide' else 'visible'
    Report.query.filter_by(target_type=kind, target_id=tid, status='open').update({'status': 'resolved'})
    AuditLog.log(user=_admin(), action='moderate_report', resource_type=kind, resource_id=tid,
                 description=f'Report on {kind} {tid}: {action}')
    db.session.commit()
    return jsonify({'msg': 'Conteúdo ocultado.' if action == 'hide' else 'Denúncia resolvida.'}), 200
