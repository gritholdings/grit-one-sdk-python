
import { startTransition, useMemo, useState, useEffect, useRef } from 'react';

import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';
import { CheckCirclFillIcon, ChevronDownIcon } from './icons';
import { apiClient } from '../lib/api-client';
import type { ModelOptions } from './chat';

interface Model {
  id: string;
  label: string;
  description?: string;
  suggested_messages: Array<string>;
  overview_html: string;
}

export function ModelSelector({
  setSelectedModelOptions,
  messagesLength,
  threadId,
  className,
  ...buttonProps
}: {
  setSelectedModelOptions: (options: ModelOptions) => void;
  messagesLength: number;
  threadId: string | null;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [models, setModels] = useState<Array<Model>>([]);
  const [selectedModelId, setSelectedModelId] = useState<string | null>(null);
  const hasInitialized = useRef(false);
  const initialModelFromQuery = useRef<string | null>(
    new URLSearchParams(window.location.search).get('model')
  );

  const selectedModel = useMemo(() => {
    if (selectedModelId) {
      return models.find((m) => m.id === selectedModelId);
    }
    return models[0];
  }, [models, selectedModelId]);

  useEffect(() => {
    async function fetchModels() {
      try {
        if (hasInitialized.current) {
          return;
        }

        const response = await apiClient.post(`/agent/api/models`, {});
        if (response.status !== 200) {
          throw new Error('Failed to fetch models');
        }
        const fetchedModels = response.data.models;
        setModels(fetchedModels);

        const modelFromQuery = initialModelFromQuery.current;

        let modelToSelect: Model | undefined;
        if (modelFromQuery) {
          const foundModel = fetchedModels.find((m: Model) => m.id === modelFromQuery);
          modelToSelect = foundModel || fetchedModels[0];
        } else if (selectedModelId) {
          modelToSelect = fetchedModels.find((m: Model) => m.id === selectedModelId) || fetchedModels[0];
        } else {
          modelToSelect = fetchedModels[0];
        }

        if (modelToSelect) {
          setSelectedModelId(modelToSelect.id);
          setSelectedModelOptions({
            modelId: modelToSelect.id,
            suggestedMessages: modelToSelect.suggested_messages,
            overviewHtml: modelToSelect.overview_html
          });

          if (modelFromQuery) {
            const newUrl = window.location.pathname;
            window.history.replaceState({}, '', newUrl);
          }

          hasInitialized.current = true;
        }
      } catch (error) {
        console.error(error);
      }
    }

    fetchModels();
  }, []);

  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger
        asChild
        className={cn(
          'w-fit data-[state=open]:bg-accent data-[state=open]:text-accent-foreground',
          className
        )}
      >
        <Button variant="outline" className="md:px-2 md:h-[34px] flex items-center gap-1" {...buttonProps}>
          {selectedModel?.label ?? 'Choose Model'}
          <ChevronDownIcon />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="min-w-[300px] bg-white">
        {models.map((model) => {
          const isActive = model.id === selectedModelId;
          return (
            <DropdownMenuItem
              key={model.id}
              onSelect={() => {
                setOpen(false);
                startTransition(() => {
                  if (messagesLength > 0 && model.id !== selectedModelId && threadId) {
                    window.location.href = `/agent/chat?model=${encodeURIComponent(model.id)}`;
                  } else {
                    setSelectedModelId(model.id);
                    setSelectedModelOptions({
                      modelId: model.id,
                      suggestedMessages: model.suggested_messages,
                      overviewHtml: model.overview_html
                    });
                  }
                });
              }}
              className="gap-4 flex flex-row justify-between items-center"
              data-active={isActive}
            >
              <div className="flex flex-col gap-1 items-start">
                {model.label}
                {model.description && (
                  <div className="text-xs text-muted-foreground">
                    {model.description}
                  </div>
                )}
              </div>
              {isActive && (
                <div className="text-primary dark:text-primary-foreground">
                  <CheckCirclFillIcon />
                </div>
              )}
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}