/**
 * Training/LMS Engine (§129) + Skills Engine (§128)
 *
 * Course counts for the modules page, skills registry, and talent directory.
 * Courses, learners and certificates are in services/trainingService.ts.
 */

import { eq, sql } from "drizzle-orm";
import { getDb } from "../db";
import { trainingCourses, memberSkills } from "../../drizzle/schema.platform";

export const trainingEngine = {
  createCourse: async (input: {
    title: string; description?: string; category?: string;
    type?: string; duration?: number; maxEnrollments?: number;
    passingScore?: number; organizationId?: number; createdBy?: number;
  }): Promise<{ id: number } | null> => {
    const db = getDb();
    if (!db) return null;
    try {
      const [result] = await db.insert(trainingCourses).values({
        title: input.title, description: input.description, category: input.category,
        type: (input.type as any) ?? "self_paced", duration: input.duration,
        maxEnrollments: input.maxEnrollments, passingScore: input.passingScore,
        organizationId: input.organizationId, createdBy: input.createdBy,
      } as any);
      return { id: Number(result.insertId) };
    } catch { return null; }
  },

  getStats: async (): Promise<Record<string, number>> => {
    const db = getDb();
    if (!db) return {};
    try {
      const counts = await db.select({ category: trainingCourses.category, count: sql<number>`count(*)` }).from(trainingCourses).groupBy(trainingCourses.category);
      return Object.fromEntries(counts.map(c => [c.category ?? "unknown", c.count]));
    } catch { return {}; }
  },
};

/** Skills engine (§128) */
export const skillsEngine = {
  addSkill: async (input: {
    userId: number; skillName: string; category?: string;
    proficiency?: string;
  }): Promise<{ id: number } | null> => {
    const db = getDb();
    if (!db) return null;
    try {
      const [result] = await db.insert(memberSkills).values({
        userId: input.userId, skillName: input.skillName,
        category: input.category, proficiency: (input.proficiency as any) ?? "intermediate",
      } as any);
      return { id: Number(result.insertId) };
    } catch { return null; }
  },

  getUserSkills: async (userId: number): Promise<any[]> => {
    const db = getDb();
    if (!db) return [];
    try {
      return db.select().from(memberSkills).where(eq(memberSkills.userId, userId));
    } catch { return []; }
  },

  searchBySkill: async (skillName: string): Promise<any[]> => {
    const db = getDb();
    if (!db) return [];
    try {
      return db.select().from(memberSkills).where(eq(memberSkills.skillName, skillName)).limit(50);
    } catch { return []; }
  },
};
