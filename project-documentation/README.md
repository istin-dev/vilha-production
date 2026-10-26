# Vilha documentation package

Audit date: **26 October 2026**. The complete PDF is **91 pages**. Cashfree is documented as the current gateway; Razorpay appears only where legacy implementation/history must be explained.

## Requested deliverables

- [Complete Word documentation](VILHA_COMPLETE_DOCUMENTATION.docx)
- [Complete PDF documentation](VILHA_COMPLETE_DOCUMENTATION.pdf)
- [Future AI session context](AI_PROJECT_CONTEXT.md)
- [Prioritized pending tasks](PENDING_TASKS.md)
- [Future R2 migration guide](R2_MIGRATION_GUIDE.md)

The full Markdown source is VILHA_COMPLETE_DOCUMENTATION.md. Architecture diagrams are embedded in Word/PDF and available as PNGs. The PDF has a page-numbered contents list and bookmarks; Word uses real heading styles for its Navigation pane.

## Verification and audit evidence

VERIFICATION_REPORT.json records file hashes, PDF parsing/rendering, Word XML validation, secret-pattern scan and unchanged source hashes. Seven representative PDF pages were rasterized; diagrams, tables, source/query pages and final sections were visually reviewed. Microsoft Word UI rendering was not available; the DOCX was reopened successfully with python-docx and its XML/media validated.

Safe local tests: **113 passed, 1 deliberately skipped, 8 files passed**. API, web and Vite configuration no-emit type checks passed. The skip is the opt-in real Firebase identity create/delete test; live credential variables were removed from the test process. Test/type logs are included. No real payment, production DB query, cloud mutation, application source edit or deployment occurred in this audit.

AUDIT_INVENTORY.json, DERIVED_SCHEMA.sql, SQL_QUERY_CATALOGUE.md and FOLDER_STRUCTURE.txt contain generated source evidence. SOURCE_HASHES.json confirms all 420 inspected non-secret original files are unchanged. There are 26 migrated tables, 73 explicit schema objects, 91 endpoint/middleware records, 254 named function/class/export records, 373 application/test SQL statements and 66 prior text/JSON/Markdown evidence files. These inventory counts are not separate test totals.

GIT_CHECKPOINT_DIFF.txt records source/migration differences between two Codex tree checkpoints. They are not commits; no normal Git commit history or remote exists. LOCKFILE_REVIEW.json records a manifest/lock version mismatch that must be resolved before certifying a clean install. Old report outcomes remain historical and are not presented as current passes.

## Main status

Core marketplace, property credits and Cashfree adapter exist and pass local tests. Real Cashfree purchase/credit delivery, current Full KYC/UPI approval and refund-event delivery remain unverified. Current uploads are D1 BLOBs; R2 is proposed. Credential rotation, storage-abuse controls, owner quota concurrency, Git/backup baseline and clean-install validation are priority follow-ups. Consult PENDING_TASKS.md before handover.

## Regenerating the documentation

The Python generators in this folder write only here. documentation-requirements.txt pins the document-generation packages. They are separate from application dependencies. inspect_project.py reads source/migrations and constructs an in-memory schema; it deliberately avoids private environment/credential values. author_documentation.py contains the audit narrative; update it when reviewing new evidence. render_documents.py builds Word/PDF and diagrams. verify_documents.py checks the final package and source hashes. Re-running inventory creates a new baseline, so preserve the original SOURCE_HASHES.json if comparing a later source state.

No commands in the future deployment/R2 examples were executed. Those examples are runbooks for a separately authorized implementation, not a record of completed work.
