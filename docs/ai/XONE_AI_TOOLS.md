# XOne AI Tools

The 17 read-only tools are registered in `src/lib/ai/toolRegistry.ts`. The chat route first requires `canUseAI` (or Super Admin), then each tool requires **all** capabilities listed below. Tool handlers also apply row-level scope checks. A Resource permission does not grant Performance access.

| Tool | Data returned | Additional required capabilities |
| --- | --- | --- |
| `searchResources` | Scoped resource search | `canViewResources`, `canUseAIResourceQuery` |
| `getResourceDetails` | Resource context | `canViewResources`, `canUseAIResourceQuery` |
| `getBenchResources` | Forecast bench list | `canViewBench`, `canViewResources`, `canUseAIResourceQuery` |
| `getUpcomingReleases` | Upcoming releases | `canViewResources`, `canUseAIResourceQuery` |
| `searchProjects` | Project search | `canViewProjects`, `canUseAIProjectQuery` |
| `getProjectDetails` | Project detail | `canViewProjects`, `canUseAIProjectQuery` |
| `getOpenResourceRequests` | Open demand | `canViewAllRequests`, `canViewResources`, `canUseAIDemandQuery` |
| `getRoleCapacityGaps` | Forecast supply/demand gaps | `canViewForecast`, `canViewDemandAnalytics`, `canUseAIForecastQuery` |
| `getFutureOverallocation` | Forecast allocation conflicts | `canViewForecast`, `canViewCapacity`, `canUseAIForecastQuery` |
| `getProjectReleaseRisk` | Project release exposure | `canViewForecast`, `canViewCapacity`, `canUseAIForecastQuery` |
| `getCandidatesForRequest` | Candidate matching | `canViewResources`, `canProposeCandidates`, `canUseAIResourceQuery` |
| `getPerson360` | Resource and Performance person context | `canViewResources`, `canUseAIResourceQuery`, `canUseAIPerformanceQuery` |
| `searchWorkforce` | Cross-module search | `canViewResources`, `canUseAIResourceQuery`, `canUseAIPerformanceQuery` |
| `getTeamLead360` | Team Lead composition | `canViewResources`, `canUseAIResourceQuery`, `canUseAIPerformanceQuery` |
| `getManagement360` | Management composition | `canViewForecast`, `canViewCapacity`, `canManagePerformance`, `canUseAIForecastQuery`, `canUseAIPerformanceQuery` |
| `getManagementAttention` | Management attention | `canViewForecast`, `canViewResources`, `canManagePerformance`, `canUseAIForecastQuery`, `canUseAIPerformanceQuery` |
| `getSkillIntelligence` | Skill supply and demand | `canViewResources`, `canUseAIResourceQuery` |

The registry is the executable permission source of truth. Resource, Performance, and Skill public contracts are used for principal data, while some tool handlers still make direct guarded Prisma lookups for reference data. Management and analytics results include availability metadata when a constituent module fails; AI must report unavailable data rather than treating it as zero.
