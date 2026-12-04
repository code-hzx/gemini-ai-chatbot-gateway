export const modelGroups = {
  chat: "对话",
  image: "图像生成",
  video: "视频生成",
  batch: "批处理",
  speech: "语音合成",
  transcription: "音频转写",
  "live-transcription": "实时转写",
  realtime: "实时语音",
  embedding: "向量嵌入",
  decision: "分类与评估",
  other: "其他模型",
} as const;

export interface DisplayModel {
  id: string;
  name: string;
  kind: keyof typeof modelGroups;
  input: string[];
  output: string[];
}
