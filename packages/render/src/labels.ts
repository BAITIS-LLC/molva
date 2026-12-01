export interface ServiceLabels {
  onScreen: string;
  image: string;
  infographic: string;
  aiDemo: string;
  demo: string;
  quiz: string;
  answer: string;
}

const EN: ServiceLabels = {
  onScreen: "On screen",
  image: "Image",
  infographic: "Infographic",
  aiDemo: "AI demo",
  demo: "Demo",
  quiz: "Quiz",
  answer: "Answer in your head — the reveal is coming.",
};

const RU: ServiceLabels = {
  onScreen: "На экране",
  image: "Изображение",
  infographic: "Инфографика",
  aiDemo: "ИИ-демонстрация",
  demo: "Демонстрация",
  quiz: "Тест",
  answer: "Ответьте про себя — разбор сейчас.",
};

/** Service chrome for a rendered lesson. Unknown languages stay in English. */
export function serviceLabels(lang: string | undefined): ServiceLabels {
  return (lang ?? "").toLowerCase().startsWith("ru") ? RU : EN;
}
