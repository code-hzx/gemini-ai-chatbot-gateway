"use client";

import {
  Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { modelGroups, type DisplayModel } from "@/lib/display-model";

type Props = {
  models: DisplayModel[];
  value: string;
  onChange: (id: string) => void;
};

export function ModelSelector({ models, value, onChange }: Props) {
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger aria-label="选择 Gemini 模型" className="max-w-full min-w-0 bg-background">
        <SelectValue />
      </SelectTrigger>
      <SelectContent align="start" className="max-h-[min(24rem,65dvh)] max-w-[calc(100vw-2rem)]">
        {Object.entries(modelGroups).map(([kind, label]) => {
          const options = models.filter((model) => model.kind === kind);
          if (!options.length) return null;
          return (
            <SelectGroup key={kind}>
              <SelectLabel>{label}</SelectLabel>
              {options.map((model) => (
                <SelectItem key={model.id} value={model.id} textValue={model.name}>
                  {model.name}
                </SelectItem>
              ))}
            </SelectGroup>
          );
        })}
      </SelectContent>
    </Select>
  );
}
