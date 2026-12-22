"use client";

import { useCallback, useEffect, useState } from "react";
import { useDataLocale } from "@/components/demo/demo-mode-context";
import { getMeta } from "@/lib/client-meta";
import type { MetaCatalog, Question } from "@/lib/types";

type Classified = Pick<Question, "disciplineId" | "disciplineName" | "topicId" | "topicName" | "subtopicId" | "subtopic">;

/**
 * Names of the subject, topic and subtopic of a question already on screen. A session under way does
 * not load its questions again when the visitor of the demo switches the language, so the names come
 * from the catalog, by id. Outside the demo they are always the question's own.
 */
export function useCatalogNames() {
  const dataLocale = useDataLocale();
  const [meta, setMeta] = useState<MetaCatalog | null>(null);
  useEffect(() => {
    if (!dataLocale) return;
    let active = true;
    getMeta(true).then((payload) => { if (active) setMeta(payload); }).catch(() => { /* the question's own names stay */ });
    return () => { active = false; };
  }, [dataLocale]);
  return useCallback((question: Classified) => {
    const named = (items: Array<{ id: number; name: string }> | undefined, id: number | null | undefined) => items?.find((entry) => entry.id === id)?.name;
    return {
      disciplineName: named(meta?.disciplines, question.disciplineId) ?? question.disciplineName,
      topicName: named(meta?.topics, question.topicId) ?? question.topicName,
      subtopic: named(meta?.subtopics, question.subtopicId) ?? question.subtopic,
    };
  }, [meta]);
}
