# ITSM Incident Reporting Automation (n8n + AI Agent + Python)

Drop a messy incident export into a folder. About a minute later you get a cleaned Excel file and a dashboard image.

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

## How it works

```mermaid
flowchart LR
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

## Design choices

- **Code does the cleaning, not the language model.** In early tests the model invented row counts. Now the agent calls a code tool and explains the numbers it returns.
- **It still works when the AI is unavailable.** If Gemini reaches its free daily limit, the cleaned file and dashboard are still produced. Only the written explanation is missing.
- **Files aren't processed twice.** Each raw file is moved to `Processed` after a successful run.
- **Incident rows aren't sent to the AI.** The model receives only the summary counts.

## Test result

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

- Input files need the same column names as the sample.
- Each run overwrites the previous files in `Cleaned`.
- There is no alert when a run fails.
- The computer must be on with n8n running.

## Possible next steps

- Pull incidents from ServiceNow or a mailbox
- Email the report to the SDM
- Keep dated copies of each report
- Send an alert when a run fails
