"""An exercise with sets on record can leave the plan without taking the person's history with it."""
from alembic import op
import sqlalchemy as sa

revision = "0013_exercise_removed_at"
down_revision = "0012_practice_sessions"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("exercises", sa.Column("removed_at", sa.DateTime(), nullable=True))


def downgrade():
    op.drop_column("exercises", "removed_at")
