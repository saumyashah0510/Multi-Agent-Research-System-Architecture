"""Initial Scholaris schema with pgvector extension.

Revision ID: 0001_initial_schema
Revises:
Create Date: 2026-12-29
"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op
from pgvector.sqlalchemy import Vector

# revision identifiers, used by Alembic.
revision: str = "0001_initial_schema"
down_revision: Union[str, None] = None
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # Enable pgvector extension (required for paper_chunks.embedding)
    op.execute("CREATE EXTENSION IF NOT EXISTS vector;")

    op.create_table(
        "users",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("email", sa.String(length=255), nullable=False),
        sa.Column("name", sa.String(length=255), nullable=True),
        sa.Column("hashed_password", sa.String(length=255), nullable=True),
        sa.Column("avatar_url", sa.String(length=1024), nullable=True),
        sa.Column("auth_provider", sa.String(length=50), nullable=False, server_default="local"),
        sa.Column("provider_user_id", sa.String(length=255), nullable=True),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(op.f("ix_users_id"), "users", ["id"], unique=False)
    op.create_index(op.f("ix_users_email"), "users", ["email"], unique=True)
    op.create_index(op.f("ix_users_provider_user_id"), "users", ["provider_user_id"], unique=False)

    op.create_table(
        "execution_logs",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("agent_name", sa.String(length=100), nullable=False),
        sa.Column("message", sa.Text(), nullable=False),
        sa.Column(
            "timestamp",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(op.f("ix_execution_logs_id"), "execution_logs", ["id"], unique=False)
    op.create_index(
        op.f("ix_execution_logs_agent_name"), "execution_logs", ["agent_name"], unique=False
    )

    op.create_table(
        "literature_reviews",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("user_query", sa.Text(), nullable=False),
        sa.Column("status", sa.String(length=50), nullable=False, server_default="pending"),
        sa.Column("synthesized_review", sa.JSON(), nullable=True),
        sa.Column("user_id", sa.Integer(), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(op.f("ix_literature_reviews_id"), "literature_reviews", ["id"], unique=False)
    op.create_index(
        op.f("ix_literature_reviews_status"), "literature_reviews", ["status"], unique=False
    )
    op.create_index(
        op.f("ix_literature_reviews_user_id"), "literature_reviews", ["user_id"], unique=False
    )

    op.create_table(
        "papers",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("title", sa.Text(), nullable=False),
        sa.Column("authors", sa.JSON(), nullable=True),
        sa.Column("abstract", sa.Text(), nullable=True),
        sa.Column("published_year", sa.Integer(), nullable=True),
        sa.Column("arxiv_id", sa.String(length=100), nullable=True),
        sa.Column("doi", sa.String(length=255), nullable=True),
        sa.Column("pubmed_id", sa.String(length=100), nullable=True),
        sa.Column("pdf_url", sa.Text(), nullable=True),
        sa.Column("sections", sa.JSON(), nullable=True),
        sa.Column("source", sa.String(length=50), nullable=True, server_default="arxiv"),
        sa.Column("relevance_score", sa.Float(), nullable=True, server_default="0.0"),
        sa.Column("is_approved", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("review_id", sa.Integer(), nullable=True),
        sa.ForeignKeyConstraint(["review_id"], ["literature_reviews.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(op.f("ix_papers_id"), "papers", ["id"], unique=False)
    op.create_index(op.f("ix_papers_arxiv_id"), "papers", ["arxiv_id"], unique=False)
    op.create_index(op.f("ix_papers_doi"), "papers", ["doi"], unique=False)
    op.create_index(op.f("ix_papers_pubmed_id"), "papers", ["pubmed_id"], unique=False)
    op.create_index(op.f("ix_papers_review_id"), "papers", ["review_id"], unique=False)

    op.create_table(
        "review_logs",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("review_id", sa.Integer(), nullable=False),
        sa.Column("agent_name", sa.String(length=100), nullable=False),
        sa.Column("message", sa.Text(), nullable=False),
        sa.Column("status", sa.String(length=50), nullable=False),
        sa.Column("payload", sa.JSON(), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(["review_id"], ["literature_reviews.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(op.f("ix_review_logs_id"), "review_logs", ["id"], unique=False)
    op.create_index(op.f("ix_review_logs_review_id"), "review_logs", ["review_id"], unique=False)
    op.create_index(op.f("ix_review_logs_agent_name"), "review_logs", ["agent_name"], unique=False)
    op.create_index(op.f("ix_review_logs_status"), "review_logs", ["status"], unique=False)

    op.create_table(
        "paper_chunks",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("paper_id", sa.Integer(), nullable=False),
        sa.Column("chunk_index", sa.Integer(), nullable=False, server_default="0"),
        sa.Column(
            "section_name", sa.String(length=150), nullable=False, server_default="Full Text"
        ),
        sa.Column("content", sa.Text(), nullable=False),
        sa.Column("embedding", Vector(384), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(["paper_id"], ["papers.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(op.f("ix_paper_chunks_id"), "paper_chunks", ["id"], unique=False)
    op.create_index(op.f("ix_paper_chunks_paper_id"), "paper_chunks", ["paper_id"], unique=False)


def downgrade() -> None:
    op.drop_index(op.f("ix_paper_chunks_paper_id"), table_name="paper_chunks")
    op.drop_index(op.f("ix_paper_chunks_id"), table_name="paper_chunks")
    op.drop_table("paper_chunks")

    op.drop_index(op.f("ix_review_logs_status"), table_name="review_logs")
    op.drop_index(op.f("ix_review_logs_agent_name"), table_name="review_logs")
    op.drop_index(op.f("ix_review_logs_review_id"), table_name="review_logs")
    op.drop_index(op.f("ix_review_logs_id"), table_name="review_logs")
    op.drop_table("review_logs")

    op.drop_index(op.f("ix_papers_review_id"), table_name="papers")
    op.drop_index(op.f("ix_papers_pubmed_id"), table_name="papers")
    op.drop_index(op.f("ix_papers_doi"), table_name="papers")
    op.drop_index(op.f("ix_papers_arxiv_id"), table_name="papers")
    op.drop_index(op.f("ix_papers_id"), table_name="papers")
    op.drop_table("papers")

    op.drop_index(op.f("ix_literature_reviews_user_id"), table_name="literature_reviews")
    op.drop_index(op.f("ix_literature_reviews_status"), table_name="literature_reviews")
    op.drop_index(op.f("ix_literature_reviews_id"), table_name="literature_reviews")
    op.drop_table("literature_reviews")

    op.drop_index(op.f("ix_execution_logs_agent_name"), table_name="execution_logs")
    op.drop_index(op.f("ix_execution_logs_id"), table_name="execution_logs")
    op.drop_table("execution_logs")

    op.drop_index(op.f("ix_users_provider_user_id"), table_name="users")
    op.drop_index(op.f("ix_users_email"), table_name="users")
    op.drop_index(op.f("ix_users_id"), table_name="users")
    op.drop_table("users")
