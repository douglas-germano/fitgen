"""Exercise library gets MoveKit's data: MET, mechanic, force, laterality, movement pattern,
aliases, the MoveKit slug (to link its media later) and a flag for the AI plan generator."""
from alembic import op
import sqlalchemy as sa

revision = "0014_exercise_library_movekit"
down_revision = "0013_exercise_removed_at"
branch_labels = None
depends_on = None


def upgrade():
    for column in (
        sa.Column("movekit_slug", sa.String(120), nullable=True),
        sa.Column("met", sa.Float(), nullable=True),
        sa.Column("mechanic", sa.String(20), nullable=True),
        sa.Column("force_type", sa.String(20), nullable=True),
        sa.Column("is_unilateral", sa.Boolean(), nullable=True),
        sa.Column("movement_patterns", sa.JSON(), nullable=True),
        sa.Column("aliases", sa.JSON(), nullable=True),
        sa.Column("featured", sa.Boolean(), nullable=True, server_default=sa.false()),
    ):
        op.add_column("exercise_library", column)
    op.create_index("ix_exercise_library_movekit_slug", "exercise_library", ["movekit_slug"], unique=True)


def downgrade():
    op.drop_index("ix_exercise_library_movekit_slug", table_name="exercise_library")
    for column in ("featured", "aliases", "movement_patterns", "is_unilateral",
                   "force_type", "mechanic", "met", "movekit_slug"):
        op.drop_column("exercise_library", column)
