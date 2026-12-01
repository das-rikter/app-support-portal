"use client";

import { IncidentManagementTable } from "@/components/incident/IncidentManagementTable";
import { PageHeader } from "@/components/shared/PageHeader";
import { Card, CardContent } from "@/components/ui/card";
import { Suspense } from "react";

export default function IncidentManagementPage() {
  return (
    <div className="space-y-6 pt-6">
      <PageHeader
        title="Incident Management"
        description="Create, edit, and delete incident records."
      />
      <Card>
        <CardContent>
          {/* The table reads ?edit=<id> with useSearchParams, which Next.js wants inside Suspense. */}
          <Suspense fallback={null}>
            <IncidentManagementTable />
          </Suspense>
        </CardContent>
      </Card>
    </div>
  );
}
