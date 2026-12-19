import { Select } from "@base-ui/react/select";
import { Check, ChevronsUpDown } from "lucide-react";
import { type Cell, statuses } from "./model.js";

type Props = {
  value: Cell["status"];
  disabled: boolean;
  onChange: (status: Cell["status"]) => void;
};

// Kaneo's ui/select.tsx uses the same Base UI primitives.
export function StatusSelect({ value, disabled, onChange }: Props) {
  return (
    <div className="kp-select">
      <Select.Root
        value={value}
        disabled={disabled}
        onValueChange={(next) => next && onChange(next)}
      >
        <Select.Label>Status</Select.Label>
        <Select.Trigger
          data-slot="select-trigger"
          className="relative inline-flex min-h-9 w-full cursor-pointer select-none items-center justify-between gap-2 rounded-lg border border-input bg-background px-[calc(--spacing(3)-1px)] text-left text-base font-normal text-foreground shadow-xs/5 outline-none ring-ring/24 transition-shadow focus-visible:border-ring focus-visible:ring-[3px] data-disabled:opacity-64 sm:min-h-8 sm:text-sm dark:bg-input/32"
        >
          <Select.Value className="flex-1 truncate" />
          <Select.Icon>
            <ChevronsUpDown className="-me-1 size-4.5 opacity-80 sm:size-4" />
          </Select.Icon>
        </Select.Trigger>
        <Select.Portal>
          <Select.Positioner
            align="start"
            sideOffset={4}
            positionMethod="fixed"
            className="z-50 select-none"
          >
            <Select.Popup
              data-slot="select-popup"
              className="min-w-(--anchor-width) rounded-lg border bg-popover text-foreground shadow-lg/5 origin-(--transform-origin) transition-[scale,opacity,translate] duration-150 ease-out data-starting-style:scale-98 data-starting-style:opacity-0 data-ending-style:scale-98 data-ending-style:opacity-0"
            >
              <Select.List className="max-h-(--available-height) overflow-y-auto p-1">
                {statuses.map((status) => (
                  <Select.Item
                    key={status}
                    value={status}
                    className="grid min-h-8 in-data-[side=none]:min-w-[calc(var(--anchor-width)+1.25rem)] cursor-default grid-cols-[1rem_1fr] items-center gap-2 rounded-sm py-1 ps-2 pe-4 text-base font-normal outline-none data-highlighted:bg-accent data-highlighted:text-accent-foreground sm:min-h-7 sm:text-sm"
                  >
                    <Select.ItemIndicator className="col-start-1">
                      <Check size={16} />
                    </Select.ItemIndicator>
                    <Select.ItemText className="col-start-2">
                      {status}
                    </Select.ItemText>
                  </Select.Item>
                ))}
              </Select.List>
            </Select.Popup>
          </Select.Positioner>
        </Select.Portal>
      </Select.Root>
    </div>
  );
}
