# OMP SQLite field guide

Use for direct database questions, exact filters, suspiciously empty results or counts. For ordinary recall use the indexed search and transcript workflow in `skill://omp-sqlite`. These are OMP 19.8.9 layouts, not a public schema contract. Check the live schema before relying on it.

## Locate the right store

`omp config path` reports the CLI's active **agent directory** (use the same profile as the target session). Defaults below use `A=~/.omp/agent` and `R=~/.omp`. `PI_CONFIG_DIR` changes the root; `--profile NAME` or `OMP_PROFILE` (`PI_PROFILE` fallback) normally gives `R=~/.omp/profiles/NAME`, `A=R/agent`. `PI_CODING_AGENT_DIR` overrides the agent directory only for the default profile, not the stats root.

On macOS/Linux with standard agent paths, an existing `$XDG_DATA_HOME/omp` (or `omp/profiles/NAME` beneath that data home for a named profile) can hold the data DBs **and** `sessions/` directly, without `agent/`. Config and skills stay under `A`. Check actual files, don't create missing databases or search other profiles by default.

| Default location | What it answers |
|---|---|
| `A/history.db` | Interactive prompt history, file-session titles and idle recap journal. Not a turn log. |
| `A/transcripts.db` | Derived FTS5 index of nonempty top-level user and assistant text. Not tool calls/results or subagents. |
| `A/sessions/<bucket>/*.jsonl` | File-backed conversation journals. Read via `archive.transcript` or `session://`, not raw files. Use returned paths; don't decode bucket names. |
| `R/stats.db` | Separately synced model usage, costs, tool metrics and rollups. Not the transcript index. |
| `A/agent.db` | Agent state, usage, settings and sensitive auth/secret storage. Optional local memory tables include `threads`, `jobs`, `stage1_outputs`. For navigation inspect schema only, never credential, secret or cache values. |
| `A/models.db`, `A/skill-descriptions.db`, `A/cache/composer.db` | Model catalog, skill routing hints and composer cache respectively. Not conversation evidence. |

Optional Mnemopi uses scoped memory banks (shared default under `A/memories/mnemopi/mnemopi.db`; state paths or `mnemopi.dbPath` can differ). Prefer scoped `recall` when available. Memory is not a verbatim conversation. See `omp://memory.md`.

## Inspect without changing data

Read `help://read/sources` before first SQLite selector use. `read` a database path for tables, or use a fixed `?q=` query, for example:

```text
~/.omp/agent/transcripts.db?q=SELECT name,type FROM pragma_table_info('messages')
~/.omp/agent/transcripts.db?q=SELECT datetime(value/1000,'unixepoch') AS last_sync_utc FROM meta WHERE key='synced_at'
~/.omp/agent/history.db?q=SELECT count(*) AS distinct_prompts,sum(use_count) AS submissions FROM history
```

`read` clips cells and `:table` can show rows. For schema only, use `pragma_table_info` or `sqlite3 -readonly -init /dev/null "$HOME/.omp/agent/history.db" '.schema history'`. These are live WAL databases: keep sidecars in place. Don't use `immutable=1`, copy only the main file, repair, checkpoint or reindex for lookup.

## Bound queries in Python `eval`

Use these for dynamic values (`read`'s `?q=` doesn't bind parameters). Select only needed fields, constrain project or file, and keep results small. Adjust the two paths for the active profile or XDG layout.

```python
from contextlib import closing
from pathlib import Path
import sqlite3

agent_data = Path.home() / '.omp' / 'agent'
stats_db = Path.home() / '.omp' / 'stats.db'
project_dir = str(Path.cwd().resolve())  # or the exact project returned by archive

def omp_rows(path, sql, **params):
    with closing(sqlite3.connect(path.as_uri() + '?mode=ro', uri=True, timeout=3)) as db:
        db.execute('PRAGMA query_only=ON')
        db.row_factory = sqlite3.Row
        return [dict(row) for row in db.execute(sql, params)]
```

### Who said it, and when?

`messages_fts.rowid → messages.id`, `messages.file → files.id`. `files.path` is unique; `files.session_id` is the **logical** key shared with history, not necessarily unique across paths. Neither integer ID is a journal entry ID or turn number. `messages.at` is Unix **milliseconds** (0 can mean unknown). Use the time and file to open a narrow `archive.transcript` window.

```python
spoken = omp_rows(agent_data / 'transcripts.db', '''
    SELECT f.session_id, f.path, m.at, m.role,
           snippet(messages_fts,0,'[',']','...',16) AS excerpt
    FROM messages_fts JOIN messages m ON m.id=messages_fts.rowid
    JOIN files f ON f.id=m.file
    WHERE messages_fts MATCH :q AND f.cwd=:cwd AND m.role=:role
    ORDER BY m.at DESC, m.id DESC LIMIT 8
''', q='"retry budget"*', cwd=project_dir, role='user')
```

Set `role='assistant'` for responses. FTS5 `"retry budget"*` matches consecutive tokens with a final prefix; `"retry"* AND "budget"*` allows separation. Binding prevents SQL injection, not FTS operators: for a literal phrase containing words use `q='"' + phrase.replace('"', '""') + '"'`. For exact punctuation use scoped `archive.grep` with an escaped pattern. Avoid `snippet` on broad queries: select IDs and times first.

### Find a typed prompt and its latest provenance

`history_fts.rowid → history.id`. `history.prompt` is unique after normalization. Resubmission increments `use_count` and replaces `created_at`, `cwd` and `session_id` with the latest submission. Project and session can be null. SDK/RPC prompts and subagent tasks aren't interactive history. Use transcript search for earlier occurrences. Composer prediction offers/accepts aren't submitted prompts.

```python
typed = omp_rows(agent_data / 'history.db', '''
    SELECT h.session_id, t.title, datetime(h.created_at,'unixepoch') AS last_utc,
           h.use_count, substr(h.prompt,1,160) AS preview
    FROM history_fts JOIN history h ON h.id=history_fts.rowid
    LEFT JOIN session_titles t ON t.session_id=h.session_id
    WHERE history_fts MATCH :q AND h.cwd=:cwd
    ORDER BY h.created_at DESC, h.id DESC LIMIT 8
''', q='"retry"*', cwd=project_dir)
```

History times are Unix **seconds**. `session_titles(session_id,title,updated_at)` has no cwd; `updated_at` is an index write, not last activity. `session_recaps(id,session_id,cwd,recap,created_at)` has zero or many rows per session, not stored in the JSONL. For a known `sid`, get recent recaps without multiplying prompt counts:

```python
summaries = omp_rows(agent_data / 'history.db', '''
    SELECT datetime(created_at,'unixepoch') AS utc, substr(recap,1,240) AS preview
    FROM session_recaps WHERE session_id=:sid ORDER BY created_at DESC,id DESC LIMIT 5
''', sid=sid)
```

### Usage for one file

Use the exact `file` from a selected archive record, not its UUID. `stats.db` has a **different** `messages` table, keyed by `(session_file,entry_id)`; `timestamp` is milliseconds. Include `purpose` to separate side requests such as titles from ordinary model calls. Unpriced usage is not evidence of zero cost.

```python
usage = omp_rows(stats_db, '''
    SELECT provider,model,purpose,count(*) AS requests,sum(total_tokens) AS tokens,
           sum(cost_total) AS recorded_cost,sum(cost_unpriced) AS unpriced
    FROM messages WHERE session_file=:file
    GROUP BY provider,model,purpose ORDER BY requests DESC LIMIT 20
''', file=session_file)
```

`tool_calls` and `tool_approvals` share `(session_file,tool_call_id)`. Don't join tool rows to requests before summing tokens: one request may have many tools. Check `file_offsets` and `max(timestamp)` for coverage; rollups can be empty or stale. Use `archive.calls`, `grep`, `stats` or `messages` for actual tool activity.

## Why the results differ

- `archive.search` matches titles, recaps and indexed text but resolves candidates through indexed files. It sorts by session activity, not best match. In this version it returns at most five matching messages per session and prints only three non-title matches. Don't count snippets as occurrences.
- Search can reuse a sync for 30 seconds or stop waiting after one second. `meta.synced_at` is a store-wide millisecond timestamp, not a guarantee for one file. `files.indexed` is a **byte offset**; `files.messages` counts message records of all roles, not FTS rows. Direct SQL doesn't refresh the index.
- Custom `--session-dir` paths, in-memory work, nested agents and cold archives may be outside the managed index. Use a known absolute transcript path with `archive.transcript` for an accessible session file. A missing row isn't proof something never happened.

Sources: `omp://session.md`, `omp://config-usage.md`, `help://eval/archive`; OMP v19.8.9 [paths](https://github.com/can1357/oh-my-pi/blob/v19.8.9/packages/utils/src/dirs.ts), [archive search](https://github.com/can1357/oh-my-pi/blob/v19.8.9/packages/coding-agent/src/archive/archive.ts), [transcript index](https://github.com/can1357/oh-my-pi/blob/v19.8.9/packages/coding-agent/src/session/transcript-index.ts), [prompt history](https://github.com/can1357/oh-my-pi/blob/v19.8.9/packages/coding-agent/src/session/history-storage.ts), [recap journal](https://github.com/can1357/oh-my-pi/blob/v19.8.9/packages/coding-agent/src/session/session-index.ts), [stats](https://github.com/can1357/oh-my-pi/blob/v19.8.9/packages/stats/src/db.ts).
