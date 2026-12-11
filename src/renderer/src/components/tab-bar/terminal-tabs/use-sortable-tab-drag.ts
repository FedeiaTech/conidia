import { useSortable } from '@dnd-kit/sortable'

/** A tab's drag handle: draggable, and a drop target for the tabs beside it. */
export function useSortableTabDrag<T extends object>(id: string, data: T) {
  const sortable = useSortable({ id, disabled: { droppable: false }, data })
  return {
    attributes: sortable.attributes,
    listeners: sortable.listeners,
    setNodeRef: sortable.setNodeRef
  }
}
