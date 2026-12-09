"""Otto's reminders are on by default, and turned on for every current user."""
from alembic import op
import sqlalchemy as sa

revision = "0007_otto_reminders_on"
down_revision = "0006_notification_agent"
branch_labels = None
depends_on = None


def upgrade():
    with op.batch_alter_table("notification_preferences") as table:
        table.alter_column("enabled", existing_type=sa.Boolean(), server_default=sa.true())
    op.execute("UPDATE notification_preferences SET enabled = TRUE WHERE enabled IS NOT TRUE")


def downgrade():
    with op.batch_alter_table("notification_preferences") as table:
        table.alter_column("enabled", existing_type=sa.Boolean(), server_default=sa.false())
