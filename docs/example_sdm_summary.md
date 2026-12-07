# ITSM incident summary

Source file: ServiceNow_Style_Sample.xlsx

## Key figures (calculated by code)
- Incidents: 150
- Open or in progress: 30
- P1: 18
- Unassigned: 11
- Missed SLA target: 57 of 120 (48%)
- Average resolution time: 23.9 hours

## AI comments
The incident report for the current period shows a significant challenge with SLA compliance, with nearly half of all resolved incidents missing their targets. While P1 incidents are being prioritized, a 31% miss rate for critical issues and high volumes in Hardware and Network categories require immediate attention.
- Overall SLA miss rate is 48%, with 57 out of 120 resolved incidents failing to meet their targets.
- Hardware incidents have the highest category miss rate at 58%, followed by Network at 52%.
- App Support and Infra Team are the lowest performing groups, missing SLAs on 52% and 51% of their resolved tickets respectively.
- There are 18 P1 incidents in total, 4 of which missed their SLA targets, resulting in a 31% miss rate for critical issues.

## Data warnings
- None

## Cleaning
- Rows in: 160
- Duplicates removed: 10
- Text fixes: 25
- Values renamed: 185
- Blanks filled: 17
- Dates converted: 270
- Rows out: 150

## Changes chosen by the agent
- Column "number" read as Incident_ID
- Column "opened_at" read as Opened_Date
- Column "resolved_at" read as Resolved_Date
- Column "priority" read as Priority
- Column "category" read as Category
- Column "assignment_group" read as Assignment_Group
- Column "assigned_to" read as Assignee
- Column "state" read as Status
- Column "location" read as Caller_Location
- Column "sla_hours" read as SLA_Target_Hrs
- Column "short_description" read as Short_Description
- Priority: "1 - Critical" changed to "P1"
- Priority: "2 - High" changed to "P2"
- Priority: "3 - Moderate" changed to "P3"
- Priority: "4 - Low" changed to "P4"
- Status: "New" changed to "Open"
- Status: "WIP" changed to "In Progress"
- Category: "Netwrok" changed to "Network"

## What the agent did
1. Inspected the columns and values
2. Tested a cleaning plan: passed
3. Looked at incidents by Assignment_Group
4. Looked at incidents by Priority
5. Looked at incidents by Category
