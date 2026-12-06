import { AgentRunPage } from "@/components/agent-insights/AgentRunPage";

type AgentRunRouteProps = {
  params: Promise<{ id: string }>;
};

export default async function AgentRunRoutePage({ params }: AgentRunRouteProps) {
  const { id } = await params;

  return <AgentRunPage runId={id} />;
}
