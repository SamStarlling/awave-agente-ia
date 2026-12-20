"use client";

import { Controller, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import type { LLMProvider } from "@awave-agente/shared";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
  MODELS,
  acceptsTemperature,
  agentFormSchema,
  modelChoices,
  type AgentFormInput,
  type AgentFormValues,
} from "@/lib/agents";

interface AgentFormProps {
  defaultValues: AgentFormInput;
  onSubmit: (values: AgentFormValues) => Promise<void>;
  submitLabel: string;
  readOnly?: boolean;
}

const TOOLS = [
  {
    name: "tools_config.search_knowledge",
    title: "Busca na Base de Conhecimento",
    description: "Permite ao agente buscar em documentos enviados",
  },
  {
    name: "tools_config.search_faq",
    title: "Busca de FAQs",
    description: "Permite ao agente consultar perguntas frequentes",
  },
] as const;

function FieldError({ show, children }: { show: unknown; children: string }) {
  return show ? <p className="text-sm text-destructive">{children}</p> : null;
}

export function AgentForm({ defaultValues, onSubmit, submitLabel, readOnly }: AgentFormProps) {
  const {
    register,
    control,
    handleSubmit,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<AgentFormInput, unknown, AgentFormValues>({
    resolver: zodResolver(agentFormSchema),
    defaultValues,
  });

  const [provider, model, temperature] = useWatch({ control, name: ["provider", "model", "temperature"] });
  const usesTemperature = acceptsTemperature(provider, model);

  return (
    <form onSubmit={handleSubmit(onSubmit)}>
      <fieldset disabled={readOnly} className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle>Informações Básicas</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="name">Nome</Label>
              <Input id="name" {...register("name")} placeholder="Assistente de Suporte" />
              <FieldError show={errors.name}>Informe um nome de até 100 caracteres.</FieldError>
            </div>

            <div className="space-y-2">
              <Label htmlFor="description">Descrição</Label>
              <Input id="description" {...register("description")} placeholder="Agente para atendimento ao cliente" />
              <FieldError show={errors.description}>Use até 500 caracteres.</FieldError>
            </div>

            <div className="space-y-2">
              <Label htmlFor="system_prompt">System Prompt</Label>
              <Textarea
                id="system_prompt"
                {...register("system_prompt")}
                placeholder="Você é um assistente de suporte..."
                rows={8}
              />
              <FieldError show={errors.system_prompt}>Informe o prompt, com até 10.000 caracteres.</FieldError>
            </div>

            <Controller
              control={control}
              name="is_active"
              render={({ field }) => (
                <div className="flex items-center gap-2">
                  <Switch id="is_active" checked={field.value} onCheckedChange={field.onChange} />
                  <Label htmlFor="is_active">Agente ativo</Label>
                </div>
              )}
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Modelo</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="provider">Provedor</Label>
                <Select
                  value={provider}
                  disabled={readOnly}
                  onValueChange={(v) => {
                    // O Radix pode emitir "" quando as opções mudam.
                    if (!v) return;
                    setValue("provider", v as LLMProvider);
                    setValue("model", MODELS[v as LLMProvider][0].id);
                  }}
                >
                  <SelectTrigger id="provider" className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="openai">OpenAI</SelectItem>
                    <SelectItem value="anthropic">Anthropic</SelectItem>
                    <SelectItem value="google">Google</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label htmlFor="model">Modelo</Label>
                <Select value={model} disabled={readOnly} onValueChange={(v) => v && setValue("model", v)}>
                  <SelectTrigger id="model" className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {modelChoices(provider, model).map((m) => (
                      <SelectItem key={m} value={m}>{m}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="temperature">Temperatura ({temperature})</Label>
                <Input
                  id="temperature"
                  type="range"
                  min="0"
                  max={provider === "anthropic" ? "1" : "2"}
                  step="0.1"
                  // Sem `disabled` aqui: o react-hook-form deixaria o campo fora do envio.
                  className={usesTemperature ? undefined : "pointer-events-none opacity-50"}
                  tabIndex={usesTemperature ? undefined : -1}
                  {...register("temperature", { valueAsNumber: true })}
                />
                {!usesTemperature && (
                  <p className="text-xs text-muted-foreground">Este modelo não usa temperatura.</p>
                )}
              </div>

              <div className="space-y-2">
                <Label htmlFor="max_tokens">Máximo de tokens</Label>
                <Input id="max_tokens" type="number" {...register("max_tokens", { valueAsNumber: true })} />
                <FieldError show={errors.max_tokens}>Use um número inteiro de 1 a 16384.</FieldError>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Ferramentas</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {TOOLS.map((tool) => (
              <Controller
                key={tool.name}
                control={control}
                name={tool.name}
                render={({ field }) => (
                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <Label htmlFor={tool.name} className="font-medium">{tool.title}</Label>
                      <p className="text-sm text-muted-foreground">{tool.description}</p>
                    </div>
                    <Switch id={tool.name} checked={field.value} onCheckedChange={field.onChange} />
                  </div>
                )}
              />
            ))}
          </CardContent>
        </Card>

        {!readOnly && (
          <Button type="submit" disabled={isSubmitting}>
            {isSubmitting ? "Salvando..." : submitLabel}
          </Button>
        )}
      </fieldset>
    </form>
  );
}
