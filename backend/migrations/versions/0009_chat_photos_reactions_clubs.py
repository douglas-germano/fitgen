"""Chat: photos, reactions, read marks for club chats, hidden messages; club conversations."""
from alembic import op
import sqlalchemy as sa

revision = "0009_chat_extras"
down_revision = "0008_direct_messages"
branch_labels = None
depends_on = None


def upgrade():
    op.alter_column("community_dm_threads", "user_a", existing_type=sa.UUID(), nullable=True)
    op.alter_column("community_dm_threads", "user_b", existing_type=sa.UUID(), nullable=True)
    op.add_column("community_dm_threads", sa.Column("group_id", sa.UUID(), sa.ForeignKey("community_groups.id", ondelete="CASCADE"), nullable=True))
    op.create_unique_constraint("uq_dm_thread_group", "community_dm_threads", ["group_id"])

    op.alter_column("community_dm_messages", "text", existing_type=sa.String(2000), nullable=True)
    op.add_column("community_dm_messages", sa.Column("image_path", sa.String(500), nullable=True))
    op.add_column("community_dm_messages", sa.Column("status", sa.String(10), nullable=False, server_default="visible"))

    op.create_table(
        "community_dm_reads",
        sa.Column("thread_id", sa.UUID(), sa.ForeignKey("community_dm_threads.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("user_id", sa.UUID(), sa.ForeignKey("users.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("read_at", sa.DateTime(), nullable=False),
    )
    op.create_table(
        "community_dm_reactions",
        sa.Column("id", sa.UUID(), primary_key=True),
        sa.Column("message_id", sa.UUID(), sa.ForeignKey("community_dm_messages.id", ondelete="CASCADE"), nullable=False),
        sa.Column("user_id", sa.UUID(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("emoji", sa.String(16), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.UniqueConstraint("message_id", "user_id", name="uq_dm_reaction_user"),
    )
    op.create_index("ix_community_dm_reactions_message_id", "community_dm_reactions", ["message_id"])


def downgrade():
    op.drop_index("ix_community_dm_reactions_message_id", table_name="community_dm_reactions")
    op.drop_table("community_dm_reactions")
    op.drop_table("community_dm_reads")
    op.drop_column("community_dm_messages", "status")
    op.drop_column("community_dm_messages", "image_path")
    op.execute("DELETE FROM community_dm_messages WHERE text IS NULL")
    op.alter_column("community_dm_messages", "text", existing_type=sa.String(2000), nullable=False)
    op.drop_constraint("uq_dm_thread_group", "community_dm_threads", type_="unique")
    op.drop_column("community_dm_threads", "group_id")
    op.execute("DELETE FROM community_dm_threads WHERE user_a IS NULL OR user_b IS NULL")
    op.alter_column("community_dm_threads", "user_b", existing_type=sa.UUID(), nullable=False)
    op.alter_column("community_dm_threads", "user_a", existing_type=sa.UUID(), nullable=False)
