import { prisma } from "@/lib/prisma";
import { bagOfWordsVector, cosineSimilarity } from "@/lib/brain/embeddings";

export async function retrieveApprovedLessons(channelId: string, brief: string, limit = 5) {
  const lessons = await prisma.knowledgeItem.findMany({
    where: { channelId, status: "approved" },
    orderBy: { updatedAt: "desc" },
    take: 50,
  });
  const query = bagOfWordsVector(brief);
  type LessonRow = (typeof lessons)[number];
  return lessons
    .map((lesson: LessonRow) => ({ lesson, score: cosineSimilarity(query, bagOfWordsVector(lesson.lesson)) }))
    .sort((a: { score: number }, b: { score: number }) => b.score - a.score)
    .slice(0, limit)
    .map((row: { lesson: LessonRow }) => row.lesson);
}

export async function retrieveSimilarScripts(channelId: string, brief: string, limit = 3) {
  const scripts = await prisma.scriptVersion.findMany({
    where: { project: { channelId } },
    select: { id: true, hook: true, body: true, versionName: true },
    orderBy: { createdAt: "desc" },
    take: 40,
  });
  const query = bagOfWordsVector(brief);
  return scripts
    .map((script) => ({
      script,
      score: cosineSimilarity(query, bagOfWordsVector(`${script.hook}\n${script.body}`)),
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}