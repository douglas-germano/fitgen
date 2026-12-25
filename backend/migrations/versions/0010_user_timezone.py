"""The timezone of each person's phone (IANA name). NULL = never told us: Brasília, as before."""
from alembic import op
import sqlalchemy as sa

revision = "0010_user_timezone"
down_revision = "0009_chat_extras"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("users", sa.Column("timezone", sa.String(64), nullable=True))


def downgrade():
    op.drop_column("users", "timezone")
