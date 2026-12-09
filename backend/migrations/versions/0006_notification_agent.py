"""Notification agent preferences (Otto decides what and when to notify)."""
from alembic import op
import sqlalchemy as sa

revision = "0006_notification_agent"
down_revision = "0005_progress_photos"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "notification_preferences",
        sa.Column("user_id", sa.UUID(), sa.ForeignKey("users.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("enabled", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("workout", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("water", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("nutrition", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("streak", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("quiet_start", sa.Integer(), nullable=False, server_default="1320"),
        sa.Column("quiet_end", sa.Integer(), nullable=False, server_default="420"),
        sa.Column("workout_minutes", sa.Integer(), nullable=True),
        sa.Column("voice_day", sa.Date(), nullable=True),
        sa.Column("voice", sa.JSON(), nullable=True),
        sa.Column("updated_at", sa.DateTime(), nullable=True),
    )


def downgrade():
    op.drop_table("notification_preferences")
