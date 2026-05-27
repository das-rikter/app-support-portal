// Static descriptions for SSIS jobs on etl01 / SSISDB.
// Keyed by project_name from catalog.executions.
// Edit this file to update what shows in the job detail drawer.

export interface JobMeta {
  description: string;
  frequency?: string;
  owner?: string;
  notes?: string;
}

const JOB_META: Record<string, JobMeta> = {
  "MileOne Weekly Unsubscribe": {
    description:
      "Processes the weekly unsubscribe list for MileOne dealership contacts, removing opted-out recipients from active mailing lists to maintain compliance.",
    frequency: "Daily",
  },
  "ThreeBirds.Analytics.LeadSource_LeadPerformance": {
    description:
      "Aggregates and transforms lead source data to produce lead performance analytics, tracking conversion rates and pipeline metrics across campaigns and channels.",
    frequency: "Daily",
  },
  "appointment-process": {
    description:
      "Processes appointment scheduling data from dealer management systems, transforming and loading appointment records for analytics reporting and campaign targeting.",
    frequency: "Daily",
  },
  "ThreeBirds.Analytics.BlueSky": {
    description:
      "Loads and transforms data for the BlueSky platform integration, syncing analytics output for downstream reporting and dashboards.",
    frequency: "Daily",
  },
  "Conquest_Mailing": {
    description:
      "Builds and exports conquest mailing lists, targeting in-market prospects who are not in the existing customer base, based on purchase propensity signals.",
    frequency: "Daily",
  },
  "ThreeBirds.Analytics.CRM": {
    description:
      "Synchronizes and transforms CRM data from dealer sources, maintaining up-to-date customer and vehicle records across the analytics platform.",
    frequency: "Daily",
  },
  "ThreeBirds.Analytics.CustomerValue": {
    description:
      "Scores and segments customers by predicted lifetime value, updating the customer value model used for targeting, personalization, and retention campaigns.",
    frequency: "Daily",
  },
  "ThreeBirds.Analytics.CVH": {
    description:
      "Processes Customer Vehicle History (CVH) records, ingesting service and transaction history from dealer systems into the analytics warehouse for reporting.",
    frequency: "Daily",
  },
  "ThreeBirds.Analytics.DDE": {
    description:
      "Runs the Direct Data Exchange (DDE) pipeline, importing raw data feeds from third-party partners and staging them for downstream transformation and loading.",
    frequency: "Daily",
  },
  "ThreeBirds.Analytics.Email": {
    description:
      "Processes email campaign delivery and engagement events (sends, opens, clicks, bounces), transforming raw ESP data into analytics-ready tables.",
    frequency: "Daily",
  },
  "Mileone_reward_member": {
    description:
      "Fetches and loads MileOne reward member records by executing an external Python/Alteryx migration script (`run.bat`). The script returns exit code 1 on every execution — this job has been failing on every daily run for at least 30 days and requires investigation of the underlying batch process.",
    frequency: "Daily",
    notes: 'Known persistent failure. Error: process exit code was "1" while expected "0".',
  },
  "ThreeBirds.Analytics.SmartSuppression": {
    description:
      "Generates and refreshes the smart suppression list, identifying contacts to exclude from campaigns based on opt-out status, send frequency caps, and engagement signals.",
    frequency: "On-demand / monthly",
  },
};

export function getJobMeta(projectName: string): JobMeta {
  return (
    JOB_META[projectName] ?? {
      description: "No description available. Add one in lib/jobDescriptions.ts.",
    }
  );
}
