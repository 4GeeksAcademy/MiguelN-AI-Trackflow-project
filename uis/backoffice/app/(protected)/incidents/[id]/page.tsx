import IncidentDetailPage from "@/components/incidents/IncidentDetailPage";

type IncidentDetailRouteProps = {
  params: Promise<{ id: string }>;
};

export default async function IncidentDetailRoutePage({ params }: IncidentDetailRouteProps) {
  const { id } = await params;

  return <IncidentDetailPage incidentId={id} />;
}
