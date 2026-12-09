import { requireUser } from "@/lib/auth";
import { getMyProjects } from "@/lib/projectAccess";
import MyProjectsList from "@/components/MyProjectsList";

export default async function MyProjectsPage() {
   const user = await requireUser();
   const projects = await getMyProjects(user);
   return <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8"><MyProjectsList projects={projects} today={new Date().toISOString()} /></main>;
}
