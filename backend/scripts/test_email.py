#!/usr/bin/env python3
"""
Send the FitGen transactional emails to an address, through Brevo.

    cd backend && python scripts/test_email.py you@example.com
"""
import os
import sys

from dotenv import load_dotenv

load_dotenv()
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from app import create_app  # noqa: E402
from app.modules.communication.application.email_service import EmailService, missing_config  # noqa: E402


def main(to_email):
    if missing_config():
        print(f"Faltam variáveis: {', '.join(missing_config())}")
        return 1
    app = create_app()
    with app.app_context():
        service = EmailService()
        base = os.getenv('FRONTEND_URL', 'https://admin.fitgen.pro').rstrip('/')
        ok = service.send_password_reset_email(to_email, f"{base}/reset-password?token=teste")
    print('✅ enviado' if ok else '❌ falhou')
    return 0 if ok else 1


if __name__ == '__main__':
    if len(sys.argv) != 2:
        print(__doc__)
        sys.exit(1)
    sys.exit(main(sys.argv[1]))
