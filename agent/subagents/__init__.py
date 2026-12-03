"""Subagent definitions for the DuckDB Analytics Agent."""

from agent.subagents.sql_writer import build_sql_writer_subagent
from agent.subagents.critic import build_critic_subagent
from agent.subagents.plotter import build_plotter_subagent

__all__ = [
    "build_sql_writer_subagent",
    "build_critic_subagent",
    "build_plotter_subagent",
]
