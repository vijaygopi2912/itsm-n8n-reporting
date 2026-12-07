# ITSM Incident Reporting Automation (n8n + AI Agent + Python)

Drop a messy incident export into a folder. About a minute later you get a cleaned Excel file and a dashboard image. The agentic version also handles file layouts it hasn't seen before and writes a summary for the manager.

![Dashboard](docs/dashboard.png)

*Dashboard built from the made-up sample data in this repository.*

## The problem

Service desk teams often collect incident data from several places, clean it by hand, build a dashboard and email it to the Service Delivery Manager (SDM). This project automates the repetitive middle part.

| Stage | In a real team | In this project |
|---|---|---|
| Input | ServiceNow, client portals, email | `ITSMRAW` folder |
| Cleaning | Manual work in Excel | n8n workflow (automated) |
| Dashboard | Manual work | Python script (automated) |
| Output | Email to the SDM | `Cleaned` folder |

I don't have access to a live ServiceNow or company mailbox for this project, so folders stand in for the input and output. The connections to ServiceNow and email are **not built here**. They would replace the first and last steps, while the cleaning and dashboard steps stay the same.

## Two versions

| | Basic (`workflow/`) | Agentic (`agentic/`) |
|---|---|---|
| Input layout | Must match the sample columns | Agent works out unfamiliar column names, wording and date formats |
| AI's role | Calls one tool and explains the result | Chooses its tools, tests a plan, corrects it, investigates, recommends a decision |
| Unclear files | Not detected | Sent to a `Review` folder with the reasons |
| Output | Cleaned Excel and dashboard | Also a summary for the SDM and a log of the agent's steps |

## Agentic version

```mermaid
flowchart TD
    A[New file in Inbox] --> B[Agent inspects the columns and values]
    B --> C[Agent proposes a cleaning plan]
    C --> D{Code tests the plan}
    D -->|Problems found| C
    D -->|Passed| E[Agent investigates SLA misses, teams, priorities]
    E --> F[Agent recommends: publish or review]
    D -->|Cannot be fixed safely| F
    F --> G{Safety check in code}
    G -->|Safe| H[Cleaned: Excel, dashboard, SDM summary]
    G -->|Doubtful| I[Review: file and reasons]
```

**The agent decides how to work. Code decides what is allowed.** The agent can't edit data directly. It proposes a plan, and code applies it and checks it again before anything is published.

Code blocks publishing when:

- A required column is missing, or a priority or status has no agreed meaning
- Dates could be read as either day first or month first
- Repeated incident IDs have different details
- Too many incidents are resolved before they were opened

Other safeguards:

- Numbers in the AI's text that don't appear in the tool results are flagged.
- If the AI is unavailable, standard files are still processed and others go to `Review`.
- If a run crashes, its file is moved to `Review` instead of being lost.

Tests with made-up data:

| File | Result |
|---|---|
| Renamed columns, day-first dates, different priority and status wording | Published, every cell correct |
| ServiceNow-style columns, US dates, a misspelled category | Published, every cell correct ([example summary](docs/example_sdm_summary.md)) |
| Unclear dates, an unknown priority and a hidden instruction to the AI | Sent to review, instruction not followed |
| Not a real Excel file | Sent to review |
| AI connection lost during a run | Sent to review, file kept |

These are a small number of tests, so check the results before relying on it for real reports.

**What the AI sees:** column names, counts and category-type values such as priority, team and location. People's names and free text are hidden, based on the column names, so an unusual column name could get through. Check your organisation's rules before using real data.

**Setup:** follow the setup steps below, with these changes:

1. Copy the `agentic` folder to `C:/Users/YOUR_USERNAME/n8n-scripts/agentic`.
2. Replace `YOUR_USERNAME` in `agentic/workflow.json` and import that file.
3. Drop files into `C:/Users/YOUR_USERNAME/.n8n-files/Agentic/Inbox`. The folders are created on the first run.

A file used 4 to 8 Gemini requests in testing, so a free daily limit covers only a few files. `node agentic/test.js` runs the rule tests without using the AI.

## How the basic version works

```mermaid
flowchart TD
    A[Every minute] --> B[Read Excel from ITSMRAW]
    B --> C[Extract rows]
    C --> D[AI Agent: runs cleaning tool, explains fixes]
    D --> E[Code: clean rows]
    E --> F[Save cleaned Excel]
    F --> G[Python: draw dashboard]
    G --> H[Move raw file to Processed]
```

Cleaning rules:

- Remove duplicate incident IDs
- Trim spaces and fix capitalization in priority, category and location
- Fill blank assignees and assignment groups with `Unassigned`
- Convert Excel date numbers into readable dates

## Design choices (basic version)

- **Code does the cleaning, not the language model.** In early tests the model invented row counts. Now the agent calls a code tool and explains the numbers it returns.
- **It still works when the AI is unavailable.** If Gemini reaches its free daily limit, the cleaned file and dashboard are still produced. Only the written explanation is missing.
- **Files aren't processed twice.** Each raw file is moved to `Processed` after a successful run.
- **Incident rows aren't sent to the AI.** The model receives only the summary counts.

## Test result (basic version)

With `sample-data/raw_incidents_sample.xlsx` (made-up data):

| Check | Result |
|---|---|
| Rows in | 160 |
| Duplicates removed | 10 |
| Text fixes | 40 |
| Blanks filled | 17 |
| Dates converted | 270 |
| Clean rows out | 150 |

Every cell of the output was compared with the known correct values, with no differences.

## Setup (Windows)

Built with n8n 2.35.7, Node.js 22 and Python 3.12.

1. Install n8n and the Python packages:
   ```
   npm install -g n8n
   pip install -r requirements.txt
   ```
2. Create these folders in `C:\Users\YOUR_USERNAME\.n8n-files`: `ITSMRAW` and `Cleaned`.
3. Copy the files in `scripts` to `C:\Users\YOUR_USERNAME\n8n-scripts`.
4. In `workflow/itsm_reporting_workflow.json`, replace every `YOUR_USERNAME` with your Windows username.
5. Start n8n with `start-n8n.cmd` and open http://localhost:5678.
6. Import the workflow file, then add your own Google Gemini API credential to the **Google Gemini Chat Model** node.
7. Publish the workflow and copy the sample file into `ITSMRAW`.

> **Security note:** n8n 2.x blocks the Execute Command node by default. `start-n8n.cmd` allows it because the workflow runs Python scripts. This lets workflows run programs on your computer, so use it only on an n8n that you alone control.

## Limits

Basic version:

- Input files need the same column names as the sample.
- Each run overwrites the previous files in `Cleaned`.

Both versions:

- There is no alert when a run fails.
- The computer must be on with n8n running.

## Possible next steps

- Pull incidents from ServiceNow or a mailbox
- Email the report to the SDM
- Keep dated copies of each report in the basic version
- Send an alert when a run fails
