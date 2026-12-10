"""Direct messages between community members."""
from alembic import op
import sqlalchemy as sa

revision = "0008_direct_messages"
down_revision = "0007_otto_reminders_on"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "community_dm_threads",
        sa.Column("id", sa.UUID(), primary_key=True),
        sa.Column("user_a", sa.UUID(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("user_b", sa.UUID(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.Column("last_message_at", sa.DateTime(), nullable=True),
        sa.Column("a_read_at", sa.DateTime(), nullable=True),
        sa.Column("b_read_at", sa.DateTime(), nullable=True),
        sa.UniqueConstraint("user_a", "user_b", name="uq_dm_pair"),
    )
    op.create_index("ix_community_dm_threads_user_a", "community_dm_threads", ["user_a"])
    op.create_index("ix_community_dm_threads_user_b", "community_dm_threads", ["user_b"])
    op.create_index("ix_community_dm_threads_last_message_at", "community_dm_threads", ["last_message_at"])
    op.create_table(
        "community_dm_messages",
        sa.Column("id", sa.UUID(), primary_key=True),
        sa.Column("thread_id", sa.UUID(), sa.ForeignKey("community_dm_threads.id", ondelete="CASCADE"), nullable=False),
        sa.Column("sender_id", sa.UUID(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("text", sa.String(2000), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=False),
    )
    op.create_index("ix_dm_thread_created", "community_dm_messages", ["thread_id", "created_at"])


def downgrade():
    op.drop_index("ix_dm_thread_created", table_name="community_dm_messages")
    op.drop_table("community_dm_messages")
    op.drop_index("ix_community_dm_threads_last_message_at", table_name="community_dm_threads")
    op.drop_index("ix_community_dm_threads_user_b", table_name="community_dm_threads")
    op.drop_index("ix_community_dm_threads_user_a", table_name="community_dm_threads")
    op.drop_table("community_dm_threads")
