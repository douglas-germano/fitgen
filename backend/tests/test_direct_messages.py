"""Direct messages: thread per pair, privacy via blocks, unread counts, polling and push."""
import os
os.environ.setdefault('SECRET_KEY', 'isolated-dm-test')
os.environ.setdefault('JWT_SECRET_KEY', 'isolated-dm-jwt-secret-32-characters')
os.environ.setdefault('DATABASE_URL', 'sqlite://')
import tempfile
import unittest
from unittest.mock import patch
from urllib.parse import quote

from flask import Flask
from flask_jwt_extended import JWTManager, create_access_token

from app.shared.extensions import db
from app.shared import model_registry  # noqa: F401
from app.modules.identity.domain.models import User
from app.modules.community.domain.models import ALL_TABLES, CommunitySettings
from app.modules.community.interface.routes_groups import groups_bp
from app.modules.community.interface.routes_messages import messages_bp
from app.modules.community.interface.routes_people import people_bp


class DirectMessageTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(); self.addCleanup(self.tmp.cleanup)
        self.app = Flask(__name__, instance_path=self.tmp.name)
        self.app.config.update(SQLALCHEMY_DATABASE_URI='sqlite://', JWT_SECRET_KEY='isolated-dm-jwt-secret-32-characters', TESTING=True, RATELIMIT_ENABLED=False)
        db.init_app(self.app); JWTManager(self.app)
        for bp in (messages_bp, people_bp, groups_bp):
            self.app.register_blueprint(bp, url_prefix='/community')
        self.ctx = self.app.app_context(); self.ctx.push(); self.addCleanup(self.ctx.pop)
        needed = ['users', 'user_profiles', 'notifications', 'workout_sessions', 'exercise_logs', 'outdoor_sessions', 'practice_sessions', 'body_metrics', 'diet_plans', 'user_streaks', 'meals', 'hydration_logs', 'hydration_goals', 'achievements', 'user_achievements', 'audit_logs', 'referral_rewards']
        db.metadata.create_all(db.engine, tables=[db.metadata.tables[n] for n in needed if n in db.metadata.tables] + ALL_TABLES)
        self.addCleanup(db.engine.dispose); self.addCleanup(db.session.remove)
        self.users = [User(name=f'Pessoa {i}', email=f'dm{i}@test.invalid', password_hash='unused') for i in range(3)]
        db.session.add_all(self.users); db.session.commit()
        self.headers = [{'Authorization': 'Bearer ' + create_access_token(identity=str(u.id))} for u in self.users]
        self.client = self.app.test_client()
        self.push = patch('app.modules.communication.application.push_service.send_to_user').start()
        patch('app.modules.community.application.moderation.check_image', return_value=(True, None)).start()
        patch('app.modules.community.interface.routes_groups.notify').start()
        self.addCleanup(patch.stopall)

    def req(self, path, user=0, method='get', **kw):
        return getattr(self.client, method)('/community' + path, headers=self.headers[user], **kw)

    def open(self, user=0, other=1):
        res = self.req('/messages/threads', user, 'post', json={'user_id': str(self.users[other].id)})
        self.assertEqual(res.status_code, 200, res.json)
        return res.json

    def test_one_thread_per_pair_from_either_side(self):
        a = self.open(0, 1)
        b = self.open(1, 0)
        self.assertEqual(a['id'], b['id'])
        self.assertEqual(a['user']['name'], 'Pessoa 1')
        self.assertTrue(a['can_send'])
        self.assertEqual(self.req('/messages/threads', method='post', json={'user_id': str(self.users[0].id)}).status_code, 404)

    def test_send_list_unread_read_and_push(self):
        t = self.open()
        sent = self.req(f"/messages/threads/{t['id']}/messages", 0, 'post', json={'text': '  Bora treinar?  '})
        self.assertEqual(sent.status_code, 201)
        self.assertEqual(sent.json['text'], 'Bora treinar?')
        self.push.assert_called_once()
        self.assertEqual(self.push.call_args.args[0], self.users[1].id)
        self.assertEqual(self.push.call_args.args[3]['link_type'], 'community_chat')
        # Sender has nothing unread; recipient does.
        self.assertEqual(self.req('/messages/unread', 0).json['threads'], 0)
        self.assertEqual(self.req('/messages/unread', 1).json['threads'], 1)
        inbox = self.req('/messages/threads', 1).json
        self.assertEqual(len(inbox), 1)
        self.assertEqual(inbox[0]['unread'], 1)
        self.assertEqual(inbox[0]['last_message']['text'], 'Bora treinar?')
        self.assertEqual(self.req(f"/messages/threads/{t['id']}/read", 1, 'post').status_code, 200)
        self.assertEqual(self.req('/messages/unread', 1).json['threads'], 0)
        msgs = self.req(f"/messages/threads/{t['id']}/messages", 1).json
        self.assertEqual([m['text'] for m in msgs['messages']], ['Bora treinar?'])
        after = self.req(f"/messages/threads/{t['id']}/messages?after={quote(msgs['messages'][-1]['created_at'])}", 1).json
        self.assertEqual(after['messages'], [])

    def test_empty_threads_stay_out_of_the_inbox(self):
        self.open()
        self.assertEqual(self.req('/messages/threads', 0).json, [])

    def test_outsiders_cannot_read_or_post(self):
        t = self.open()
        self.assertEqual(self.req(f"/messages/threads/{t['id']}/messages", 2).status_code, 404)
        self.assertEqual(self.req(f"/messages/threads/{t['id']}/messages", 2, 'post', json={'text': 'oi'}).status_code, 404)

    def test_block_hides_thread_and_stops_messages(self):
        t = self.open()
        self.req(f"/messages/threads/{t['id']}/messages", 0, 'post', json={'text': 'oi'})
        self.assertEqual(self.req('/blocks', 1, 'post', json={'user_id': str(self.users[0].id)}).status_code, 200)
        self.assertEqual(self.req(f"/messages/threads/{t['id']}/messages", 0, 'post', json={'text': 'oi?'}).status_code, 404)
        self.assertEqual(self.req('/messages/threads', 1).json, [])
        self.assertEqual(self.req('/messages/threads', 0, 'post', json={'user_id': str(self.users[1].id)}).status_code, 403)

    def test_hidden_profiles_cannot_be_messaged(self):
        db.session.add(CommunitySettings(user_id=self.users[2].id, discoverable=False)); db.session.commit()
        self.assertEqual(self.req('/messages/threads', 0, 'post', json={'user_id': str(self.users[2].id)}).status_code, 403)

    def test_rejects_empty_and_long_text(self):
        t = self.open()
        self.assertEqual(self.req(f"/messages/threads/{t['id']}/messages", 0, 'post', json={'text': '   '}).status_code, 400)
        self.assertEqual(self.req(f"/messages/threads/{t['id']}/messages", 0, 'post', json={'text': 'x' * 2001}).status_code, 400)


    def test_photo_message_reactions_seen_and_delete(self):
        import io
        from PIL import Image
        buf = io.BytesIO(); Image.new('RGB', (2000, 1000), (10, 200, 30)).save(buf, 'JPEG')
        t = self.open()
        res = self.req(f"/messages/threads/{t['id']}/messages", 0, 'post', data={'file': (io.BytesIO(buf.getvalue()), 'a.jpg')}, content_type='multipart/form-data')
        self.assertEqual(res.status_code, 201, res.json)
        self.assertTrue(res.json['has_image'])
        self.assertIsNone(res.json['text'])
        mid = res.json['id']
        img = self.req(f'/messages/{mid}/image', 1)
        self.assertEqual(img.status_code, 200)
        self.assertEqual(self.req(f'/messages/{mid}/image', 2).status_code, 404)
        self.assertEqual(self.req('/messages/threads', 1).json[0]['last_message']['has_image'], True)
        # Reactions: one per person, replaceable.
        self.assertEqual(self.req(f'/messages/{mid}/reaction', 1, 'put', json={'emoji': '🔥'}).json['reactions'], [{'emoji': '🔥', 'count': 1, 'mine': True}])
        self.assertEqual(self.req(f'/messages/{mid}/reaction', 1, 'put', json={'emoji': '❤️'}).json['my_reaction'], '❤️')
        self.assertEqual(self.req(f'/messages/{mid}/reaction', 1, 'put', json={'emoji': '🤡'}).status_code, 400)
        # Seen: the other person's read mark comes back to the sender.
        self.assertIsNone(self.req(f"/messages/threads/{t['id']}/messages", 0).json['other_read_at'])
        self.req(f"/messages/threads/{t['id']}/read", 1, 'post')
        self.assertIsNotNone(self.req(f"/messages/threads/{t['id']}/messages", 0).json['other_read_at'])
        # Only the sender deletes.
        self.assertEqual(self.req(f'/messages/{mid}', 1, 'delete').status_code, 403)
        self.assertEqual(self.req(f'/messages/{mid}', 0, 'delete').status_code, 200)
        self.assertEqual(self.req(f"/messages/threads/{t['id']}/messages", 1).json['messages'], [])

    def test_offensive_text_is_refused(self):
        t = self.open()
        self.assertEqual(self.req(f"/messages/threads/{t['id']}/messages", 0, 'post', json={'text': 'seu arrombado'}).status_code, 422)

    def test_report_message(self):
        t = self.open()
        mid = self.req(f"/messages/threads/{t['id']}/messages", 0, 'post', json={'text': 'oi'}).json['id']
        self.assertEqual(self.req('/reports', 0, 'post', json={'target_type': 'message', 'target_id': mid}).status_code, 404)  # not your own
        self.assertEqual(self.req('/reports', 2, 'post', json={'target_type': 'message', 'target_id': mid}).status_code, 404)  # outsider
        self.assertEqual(self.req('/reports', 1, 'post', json={'target_type': 'message', 'target_id': mid}).status_code, 201)

    def test_club_chat(self):
        g = self.req('/groups', 0, 'post', json={'name': 'Turma'}).json
        self.req('/groups/join', 1, 'post', json={'code': g['invite_code']})
        self.assertEqual(self.req(f"/groups/{g['id']}/chat", 2).status_code, 403)
        t = self.req(f"/groups/{g['id']}/chat", 0).json
        self.assertEqual(t['kind'], 'group')
        self.assertEqual(self.req(f"/groups/{g['id']}/chat", 1).json['id'], t['id'])
        self.req(f"/messages/threads/{t['id']}/messages", 0, 'post', json={'text': 'Bora treinar amanhã?'})
        self.assertEqual(self.push.call_args.args[0], self.users[1].id)
        self.assertEqual(self.push.call_args.args[1], 'Turma')
        self.assertEqual(self.req('/messages/unread', 1).json['threads'], 1)
        inbox = self.req('/messages/threads', 1).json
        self.assertEqual((inbox[0]['kind'], inbox[0]['group']['name'], inbox[0]['unread']), ('group', 'Turma', 1))
        self.assertEqual(self.req(f"/messages/threads/{t['id']}/messages", 2).status_code, 404)
        self.req(f"/messages/threads/{t['id']}/read", 1, 'post')
        self.assertEqual(self.req('/messages/unread', 1).json['threads'], 0)
        # Messages from someone I blocked disappear from the club chat for me.
        self.req('/blocks', 1, 'post', json={'user_id': str(self.users[0].id)})
        self.assertEqual(self.req(f"/messages/threads/{t['id']}/messages", 1).json['messages'], [])

    def test_suggested_people(self):
        g = self.req('/groups', 0, 'post', json={'name': 'Corrida'}).json
        self.req('/groups/join', 1, 'post', json={'code': g['invite_code']})
        res = self.req('/users/suggested', 0).json
        self.assertEqual([(u['id'], u['reason']) for u in res], [(str(self.users[1].id), 'No clube Corrida')])
        self.req(f'/users/{self.users[1].id}/follow', 0, 'put')
        self.assertEqual(self.req('/users/suggested', 0).json, [])


if __name__ == '__main__':
    unittest.main()
