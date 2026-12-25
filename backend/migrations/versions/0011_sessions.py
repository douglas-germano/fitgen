"""Ending sessions on password change, and proof that an email belongs to the person."""
from alembic import op
import sqlalchemy as sa

revision = "0011_sessions"
down_revision = "0010_user_timezone"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("users", sa.Column("sessions_valid_from", sa.DateTime(), nullable=True))
    op.add_column("users", sa.Column("email_verified_at", sa.DateTime(), nullable=True))


def downgrade():
    op.drop_column("users", "email_verified_at")
    op.drop_column("users", "sessions_valid_from")
