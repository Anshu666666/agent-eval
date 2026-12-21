"""Subagent definitions for the DuckDB Analytics Agent."""

from agent.subagents.sql_writer import build_sql_writer_subagent
from agent.subagents.critic import build_critic_subagent, parse_critic_verdict
from agent.subagents.plotter import build_plotter_subagent

__all__ = [
    "build_sql_writer_subagent",
    "build_critic_subagent",
    "parse_critic_verdict",
    "build_plotter_subagent",
]
