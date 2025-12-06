# Дизайн системы координат для динамического Board

## Дата: Декабрь 2025
## Статус: ✅ Реализовано

---

## 1. Проблема

### Контекст

Board представляет собой сетку фиксированной ширины (4 ячейки) с динамической высотой. Изначально использовалась система абсолютных координат:

```typescript
interface Position {
  x: number  // 0-3 (фиксированная ширина)
  y: number  // 0-∞ (динамическая высота)
}

interface Cell {
  x: number
  y: number
  tile: Tile | null
}
```

### Новое требование

Добавить возможность пользователю **вставлять и удалять пустые ряды в любое место доски**:
- Вставка в начало (перед всеми рядами)
- Вставка в середину (между существующими рядами)
- Вставка в конец (после всех рядов)
- Удаление ряда (с перемещением тайлов в pool)

### Проблемы с текущей системой

#### 1. Массовое перевычисление координат

При вставке ряда в позицию y=5, все тайлы с y≥5 должны сдвинуться на +1:

```typescript
// До вставки
tiles: [
  { id: "A", position: { x: 0, y: 5 } },
  { id: "B", position: { x: 1, y: 6 } },
  { id: "C", position: { x: 2, y: 7 } }
]

// После вставки ряда в y=5
tiles: [
  { id: "A", position: { x: 0, y: 6 } },  // Координата изменилась!
  { id: "B", position: { x: 1, y: 7 } },  // Координата изменилась!
  { id: "C", position: { x: 2, y: 8 } }   // Координата изменилась!
]
```

**Проблема**: Требуется создать TileDiff для КАЖДОГО тайла, что неэффективно.

#### 2. Конфликты истории (Undo/Redo)

История операций хранит координаты в формате `{ x, y }`:

```typescript
// User размещает тайл на y=7
history.past.push({
  tileId: "tile-123",
  before: null,
  after: { position: { x: 2, y: 7 } },
  operationType: "PLACE_TILE"
})

// Затем другой пользователь вставляет ряд в y=5
// Теперь ряд y=7 стал y=8

// При undo первого пользователя:
// Тайл удаляется с y=7, но это уже ДРУГОЙ ряд!
```

**Проблема**: Координаты в истории становятся невалидными после вставки рядов.

#### 3. Конфликты версий (Optimistic Concurrency Control)

Система использует версионный контроль для разрешения конфликтов:

```typescript
// User A (version 5): вставляет ряд в y=5
INSERT_ROW { y: 5 }
→ version 6

// User B (version 5): размещает тайл на y=7
PLACE_TILE { tileId: "tile-123", position: { x: 2, y: 7 } }
→ CONFLICT! version mismatch
```

**Проблема**: User B получает conflict, хотя его операция не конфликтует с User A (разные ряды). Система не может автоматически применить операцию User B поверх новой версии.

#### 4. Невозможность auto-rebase

Auto-rebase позволяет автоматически применять неконфликтующие операции поверх новой версии:

```typescript
// User B хотел разместить тайл на "7-й ряд сверху"
// После вставки ряда User A, "7-й ряд" теперь имеет y=8
// Но diff User B содержит y=7, который теперь указывает на ДРУГОЙ ряд

// Система не может безопасно применить операцию User B
```

**Проблема**: Невозможно определить, куда именно пользователь хотел поместить тайл.

---

## 2. Рассмотренные решения

### Решение 1: Stable Row IDs ⭐ (Выбрано)

#### Концепция

Вместо числовых индексов (y: 0, 1, 2...) использовать **уникальные идентификаторы рядов**:

```typescript
interface Row {
  id: string          // "row-uuid-1234" - стабильный идентификатор
  order: number       // 0, 1, 2, 3... - порядковый номер для сортировки
  createdAt: string   // ISO timestamp
}

interface Position {
  x: number       // 0-3 (не меняется)
  rowId: string   // "row-uuid-1234" - ссылка на Row.id
}

interface Board {
  id: string
  version: number
  width: 4
  rows: Row[]     // Массив рядов с уникальными ID
  cells: Cell[]
  updatedAt: string
  updatedBy: string
}
```

#### Как работает

**Пример вставки ряда**:

```typescript
// До вставки
rows: [
  { id: "row-1", order: 0 },
  { id: "row-2", order: 1 },
  { id: "row-3", order: 2 }
]

tile1.position = { x: 1, rowId: "row-2" }  // Тайл на row-2

// Вставка ряда между row-1 и row-2
rows: [
  { id: "row-1", order: 0 },
  { id: "row-NEW", order: 1 },  // ← Новый ряд
  { id: "row-2", order: 2 },    // ← order изменился
  { id: "row-3", order: 3 }     // ← order изменился
]

tile1.position = { x: 1, rowId: "row-2" }  // ← Координата НЕ ИЗМЕНИЛАСЬ!
```

**Ключевое преимущество**: `rowId` остается стабильным при вставке/удалении других рядов. Меняется только `order` для сортировки рядов.

#### Fractional Ordering

При вставке ряда используется дробный `order` для избежания перевычисления всех рядов:

```typescript
// Вставка между order=1 и order=2
const newOrder = (1 + 2) / 2  // = 1.5

rows: [
  { id: "row-1", order: 0 },
  { id: "row-2", order: 1 },
  { id: "row-NEW", order: 1.5 },  // ← Дробный order
  { id: "row-3", order: 2 }
]
```

#### Automatic Rebalance

Server периодически нормализует `order` к целым числам:

```typescript
// До rebalance
rows: [
  { id: "row-1", order: 0 },
  { id: "row-2", order: 1 },
  { id: "row-NEW", order: 1.5 },
  { id: "row-3", order: 2 }
]

// После rebalance
rows: [
  { id: "row-1", order: 0 },
  { id: "row-2", order: 1 },
  { id: "row-NEW", order: 2 },  // ← Целое число
  { id: "row-3", order: 3 }     // ← Целое число
]
```

**Важно**: Rebalance не меняет `rowId`, поэтому координаты тайлов остаются валидными.

#### Плюсы

- ✅ **Стабильные координаты**: `rowId` не меняется при вставке/удалении других рядов
- ✅ **Auto-rebase возможен**: Можно проверить, что `rowId` существует и ячейка пустая
- ✅ **Undo/redo работает**: История содержит стабильные `rowId`
- ✅ **Нет массового перевычисления**: Только `order` меняется, координаты тайлов остаются
- ✅ **Версионный контроль работает**: OCC работает как раньше
- ✅ **Backward compatible**: Можно мигрировать существующие данные (y → rowId)
- ✅ **Production-ready**: Используется в Notion, Figma, Google Docs

#### Минусы

- ❌ **Средняя сложность реализации**: Требуется migration + изменения во всех операциях
- ❌ **Rebalance overhead**: Нужен алгоритм нормализации `order` (но это server-side)
- ❌ **Дополнительная память**: Хранение row IDs + order (~100 байт на ряд)
- ❌ **Проверка существования ряда**: При undo нужно проверять, что ряд не удален

---

### Решение 2: Fractional Coordinates

#### Концепция

Использовать **дробные числа** для y-координат:

```typescript
interface Position {
  x: number
  y: number  // Может быть дробным: 0, 0.5, 1, 1.25, 1.5, 2...
}
```

#### Как работает

```typescript
// До вставки
rows: [{ y: 0 }, { y: 1 }, { y: 2 }]
tile1.position = { x: 1, y: 2 }

// Вставка ряда между y=1 и y=2
rows: [
  { y: 0 },
  { y: 1 },
  { y: 1.5 },  // ← Дробная координата
  { y: 2 }     // ← Существующий ряд НЕ МЕНЯЕТСЯ
]

tile1.position = { x: 1, y: 2 }  // ← Координата стабильна!
```

#### Плюсы

- ✅ **Простая реализация**: Минимальные изменения в типах (y остается number)
- ✅ **Стабильные координаты до rebalance**: Существующие y не меняются при вставке
- ✅ **Auto-rebase работает**: y-координаты остаются валидными

#### Минусы

- ❌ **Числовая нестабильность**: Дроби становятся сложными (1.125 → 1.0625 → 1.03125...)
- ❌ **Проблемы с floating-point**: Нужны epsilon-based сравнения
- ❌ **Rebalance обязателен**: Без него координаты станут нечитаемыми
- ❌ **Большой rebalance diff**: Каждый тайл получает новую координату (массовое обновление)
- ❌ **Сложность UI**: Как отображать "ряд 1.5" пользователю?

---

### Решение 3: Relative Positioning (CRDT)

#### Концепция

Хранить координаты **относительно предыдущего элемента** (linked list):

```typescript
interface Row {
  id: string
  afterRowId: string | null  // null = первый ряд
}

interface Position {
  x: number
  rowId: string  // Ссылка на Row.id
}
```

#### Как работает

```typescript
rows: [
  { id: "row-1", afterRowId: null },      // Первый ряд
  { id: "row-2", afterRowId: "row-1" },   // После row-1
  { id: "row-3", afterRowId: "row-2" }    // После row-2
]
```

**CRDT-разрешение конфликтов**:

```typescript
// User A и User B одновременно вставляют ряды после row-1

// После слияния (lexicographic ordering):
rows: [
  { id: "row-1", afterRowId: null },
  { id: "row-A", afterRowId: "row-1" },  // ← "A" < "B"
  { id: "row-B", afterRowId: "row-1" },  // ← Оба ссылаются на row-1
  { id: "row-2", afterRowId: "row-1" }
]
```

#### Плюсы

- ✅ **Conflict-free**: Два пользователя могут вставлять ряды одновременно без OCC конфликтов
- ✅ **Стабильные координаты**: `rowId` не меняется
- ✅ **Auto-merge**: Server автоматически объединяет concurrent inserts

#### Минусы

- ❌ **Сложная реализация**: Требует CRDT логики на сервере
- ❌ **Непредсказуемый порядок**: User B может увидеть row-A вставленным между его рядами
- ❌ **Нет версионного контроля**: OCC не работает (нет конфликтов = нет защиты от race conditions)
- ❌ **Производительность**: Traverse linked list для каждого рендера

---

## 3. Сравнительная таблица

| Критерий | Stable Row IDs | Fractional Coords | Relative Position |
|----------|----------------|-------------------|-------------------|
| **Стабильность координат** | ✅ Полная | ⚠️ До rebalance | ✅ Полная |
| **Auto-rebase** | ✅ Да | ⚠️ С ограничениями | ✅ Да |
| **Undo/redo** | ✅ Работает | ⚠️ До rebalance | ✅ Работает |
| **Версионный контроль** | ✅ Сохраняется | ✅ Сохраняется | ❌ Теряется |
| **Сложность реализации** | ⚠️ Средняя | ✅ Низкая | ❌ Высокая |
| **Migration path** | ✅ Ясный | ✅ Простой | ❌ Сложный |
| **Production-ready** | ✅ Да | ⚠️ С rebalance | ❌ Experimental |

---

## 4. Выбранное решение: Stable Row IDs

### Причины выбора

1. **Production-ready с первого дня**: Решение проверено индустрией (Notion, Figma, Google Docs)
2. **Полная поддержка auto-rebase**: Future-proof архитектура
3. **Избегаем двойной миграции**: Не нужен переход с Fractional на Stable
4. **Версионный контроль работает**: OCC защищает от race conditions
5. **Undo/redo стабилен**: История остается валидной после вставки рядов

### Ключевые изменения

#### До (y-координаты)

```typescript
interface Position {
  x: number
  y: number  // Абсолютная координата
}

interface Cell {
  x: number
  y: number
  tile: Tile | null
}

interface Board {
  id: string
  version: number
  width: 4
  height: number  // Динамическая высота
  cells: Cell[]
}
```

#### После (Stable Row IDs)

```typescript
interface Row {
  id: string          // Уникальный UUID
  order: number       // Дробный порядок для сортировки
  createdAt: string
}

interface Position {
  x: number       // 0-3 (без изменений)
  rowId: string   // Ссылка на Row.id
}

interface Cell {
  x: number       // 0-3 (без изменений)
  rowId: string   // Ссылка на Row.id
  tile: Tile | null
}

interface Board {
  id: string
  version: number
  width: 4
  rows: Row[]     // Массив рядов с stable IDs
  cells: Cell[]   // height удален (вычисляется как rows.length)
}
```

### Новые операции

#### INSERT_ROW

Вставить пустой ряд:

```typescript
interface RowDiff {
  rowId: string
  before: null
  after: { order: number }
  operationType: "INSERT_ROW"
}

// Пример: вставить ряд между order=1 и order=2
{
  rowId: "row-new-uuid",
  before: null,
  after: { order: 1.5 },
  operationType: "INSERT_ROW"
}
```

Server автоматически:
- Создает 4 пустые ячейки для нового ряда (x: 0, 1, 2, 3)
- Запускает rebalance для нормализации `order`

#### REMOVE_ROW

Удалить ряд:

```typescript
interface RowDiff {
  rowId: string
  before: { order: number }
  after: null
  operationType: "REMOVE_ROW"
}
```

Server автоматически:
- Удаляет все cells с `rowId`
- Перемещает все тайлы из ряда в `pool`
- Запускает rebalance для нормализации `order`

#### REORDER_ROW

Изменить порядок ряда (используется для rebalance):

```typescript
interface RowDiff {
  rowId: string
  before: { order: number }
  after: { order: number }
  operationType: "REORDER_ROW"
}
```

---

## 5. Реализация

### Статус

✅ **ЗАВЕРШЕНА** (Декабрь 2025)

### Изменённые файлы

#### Frontend

| Файл | Изменения |
|------|-----------|
| `app/types/board.ts` | Row interface, Position.rowId, Cell.rowId |
| `app/types/diff.ts` | RowDiff interface, новые операции (INSERT_ROW, REMOVE_ROW, REORDER_ROW) |
| `app/utils/diff.ts` | applyRowDiff(), обновлены все функции создания дифов |
| `app/utils/board.ts` | Работа с rowId вместо y |
| `app/hooks/useBoardQueue.ts` | insertRow(), removeRow() операции |
| `app/components/board/Board.tsx` | UI для управления рядами (Insert/Remove кнопки), row highlight on hover |
| `app/components/board/BoardCell.tsx` | rowId в droppable data для drag-and-drop |
| `app/components/board/BoardTile.tsx` | Позиционирование по row order вместо y |
| `app/graphql/queries.ts` | Обновленные GraphQL запросы (rows вместо height) |
| `app/routes/demo/queue/board.$boardId.tsx` | BFF action с discrimination Diff union |

#### Backend

| Файл | Изменения |
|------|-----------|
| `api/src/board/board.types.ts` | Row interface, Position.rowId, Cell.rowId |
| `api/src/board/schema.graphql` | Row type, RowDiff type, новые мутации |
| `api/src/board/board.store.ts` | Логика с rowId, applyRowDiff(), rebalanceRowOrder() |
| `api/src/board/board.resolver.ts` | Валидация rowId existence, обработка RowDiff |

### Ключевые особенности

#### 1. Fractional Ordering при вставке

```typescript
function calculateInsertOrder(afterRowId: string | null, rows: Row[]): number {
  if (afterRowId === null) {
    // Вставка в начало
    const firstRow = rows.find(r => r.order === 0)
    return firstRow ? -0.5 : 0
  }

  const afterRow = rows.find(r => r.id === afterRowId)!
  const nextRow = rows
    .filter(r => r.order > afterRow.order)
    .sort((a, b) => a.order - b.order)[0]

  if (!nextRow) {
    // Вставка в конец
    return afterRow.order + 1
  }

  // Вставка между afterRow и nextRow
  return (afterRow.order + nextRow.order) / 2
}
```

#### 2. Automatic Rebalance после INSERT_ROW

```typescript
function rebalanceRowOrder(rows: Row[]): RowDiff[] {
  const diffs: RowDiff[] = []

  rows
    .sort((a, b) => a.order - b.order)
    .forEach((row, index) => {
      if (row.order !== index) {
        diffs.push({
          rowId: row.id,
          before: { order: row.order },
          after: { order: index },
          operationType: "REORDER_ROW"
        })
      }
    })

  return diffs
}
```

**Когда запускается**:
- После каждой INSERT_ROW операции (server-side)
- Клиент получает rebalance дифы автоматически в `latestHistory`

#### 3. Row Highlight on Hover

Визуальная индикация при наведении на кнопку "Remove":

```typescript
// app/components/board/Board.tsx
const [hoveredRemoveRowId, setHoveredRemoveRowId] = useState<string | null>(null)

<button
  type="button"
  onClick={() => onRemoveRow?.(row.id)}
  onMouseEnter={() => setHoveredRemoveRowId(row.id)}
  onMouseLeave={() => setHoveredRemoveRowId(null)}
>
  − Remove
</button>

// app/components/board/BoardCell.tsx
<BoardCell
  cell={cell}
  isRowHovered={hoveredRemoveRowId === row.id}  // Подсветка красным
/>
```

#### 4. Undo/Redo с проверкой существования ряда

```typescript
function canApplyDiff(diff: TileDiff, board: Board): boolean {
  if (diff.operationType === "PLACE_TILE" && diff.after) {
    // Проверить, что целевой ряд существует
    const targetRow = board.rows.find(r => r.id === diff.after!.position.rowId)
    if (!targetRow) {
      console.warn(`Cannot place tile: row ${diff.after.position.rowId} not found`)
      return false
    }
  }

  return true
}
```

**UI**: Если ряд удален, кнопка "Undo" disabled с tooltip "Cannot undo: row was deleted".

#### 5. BFF Diff Discrimination

GraphQL backend ожидает discriminated union (tileDiff | rowDiff), но клиент работает с union типом:

```typescript
// app/routes/demo/queue/board.$boardId.tsx (BFF action)
const graphqlInput: {
  imprintId: string
  version: number
  tileDiff?: typeof input.diff
  rowDiff?: typeof input.diff
} = {
  imprintId: input.imprintId,
  version: input.version,
}

// Дискриминация Diff union по operationType
if (
  input.diff.operationType === "INSERT_ROW" ||
  input.diff.operationType === "REMOVE_ROW" ||
  input.diff.operationType === "REORDER_ROW"
) {
  graphqlInput.rowDiff = input.diff
} else {
  graphqlInput.tileDiff = input.diff
}
```

---

## 6. Миграция данных

### Алгоритм миграции

```typescript
// 1. Для каждой уникальной y-координаты создать Row record
const uniqueY = [...new Set(board.cells.map(c => c.y))].sort((a, b) => a - b)

const rows: Row[] = uniqueY.map((y, index) => ({
  id: `row-${board.id}-${y}`,
  order: index,
  createdAt: new Date().toISOString(),
}))

// 2. Обновить все Cell records: y → rowId
const cells: Cell[] = board.cells.map(cell => ({
  x: cell.x,
  rowId: `row-${board.id}-${cell.y}`,
  tile: cell.tile,
}))

// 3. Обновить все Tile records: position.y → position.rowId
const tiles: Tile[] = board.tiles.map(tile => {
  if (!tile.position) return tile

  return {
    ...tile,
    position: {
      x: tile.position.x,
      rowId: `row-${board.id}-${tile.position.y}`,
    }
  }
})

// 4. Обновить Board: удалить height, добавить rows
const migratedBoard: Board = {
  ...board,
  rows,
  cells,
  // height удален
}
```

### Rollback план

Если миграция провалится, можно восстановить y-координаты из Row.order:

```typescript
// Rollback: Row.order → Cell.y
const cells: Cell[] = board.cells.map(cell => {
  const row = board.rows.find(r => r.id === cell.rowId)!

  return {
    x: cell.x,
    y: row.order,  // Восстановление y из order
    tile: cell.tile,
  }
})
```

---

## 7. Как работает Rebalance (подробный разбор)

### Что делает rebalance

Rebalance нормализует дробные `order` значения обратно к целым числам:

```typescript
// До rebalance (после нескольких вставок)
rows: [
  { id: "row-1", order: 0 },
  { id: "row-2", order: 1 },
  { id: "row-3", order: 1.5 },     // Вставка 1
  { id: "row-4", order: 1.25 },    // Вставка 2 (между 1 и 1.5)
  { id: "row-5", order: 1.375 },   // Вставка 3 (между 1.25 и 1.5)
  { id: "row-6", order: 2 }
]

// После rebalance
rows: [
  { id: "row-1", order: 0 },
  { id: "row-2", order: 1 },
  { id: "row-4", order: 2 },  // ← Целое число
  { id: "row-5", order: 3 },  // ← Целое число
  { id: "row-3", order: 4 },  // ← Целое число
  { id: "row-6", order: 5 }
]
```

### Практические проблемы БЕЗ rebalance

#### 1. Floating-point precision loss (критично!)

JavaScript использует IEEE 754 double precision (53 бита для мантиссы). После многих вставок:

```typescript
// После 10 вставок между order=1 и order=2:
order: 1.0009765625

// После 20 вставок:
order: 1.00000095367431640625

// После 50 вставок:
order: 1.0000000000000888178419700125  // Потеря точности!

// В какой-то момент:
newOrder = (1.0000000000000888 + 1.0000000000000889) / 2
// = 1.0000000000000888 (округление!)
// = Невозможно вставить новый ряд между ними!
```

**Реальная проблема**: После ~50-60 вставок в одну область, система **физически не сможет** вставить новый ряд (числа станут неразличимы).

#### 2. Database sorting issues

Некоторые базы данных (особенно при индексировании):

```sql
-- PostgreSQL с очень близкими float значениями
SELECT * FROM rows ORDER BY "order" ASC;

-- Может вернуть неожиданный порядок из-за округления при индексации
-- order: 1.0000000000000001 и 1.0000000000000002 могут быть неразличимы в индексе
```

#### 3. JSON serialization overhead

```json
// Без rebalance
{
  "order": 1.00000000000001234567890123456789
}
// 41 символ для одного числа!

// С rebalance
{
  "order": 2
}
// 1 символ
```

При тысячах рядов это существенная разница в размере payload.

### Где выполняется rebalance

**Backend (server-side) ✅** - Rebalance запускается **автоматически на backend** после INSERT_ROW операции.

**Client (frontend)** - Клиент получает результаты rebalance в `latestHistory`, но **не инициирует и не управляет** процессом.

### Практическая польза

#### На Backend ✅✅✅

1. **Предотвращение precision loss** (критично для долгосрочной работы)
2. **Гарантия возможности вставки** (всегда можно вставить новый ряд)
3. **Читаемость данных в БД** (легче дебажить)
4. **Оптимизация индексов** (целые числа эффективнее для индексов)

#### На Client ⚠️ (минимальная)

1. **Читаемость в DevTools** (order: 2 вместо order: 1.375)
2. **Синхронизация с backend** (клиент получает актуальные order)

**НО**: Для пользователя визуально **ничего не меняется**! Порядок рядов остается тот же, `rowId` стабильны.

### Полный Flow: INSERT_ROW с автоматическим rebalance

#### 1. Клиент инициирует вставку ряда

```typescript
// app/hooks/useBoardQueue.ts
function insertRow(afterRowId: string | null) {
  const rowId = `row-${Date.now()}-${Math.random()}`

  const diff: RowDiff = {
    rowId,
    before: null,
    after: {
      order: calculateOrder(afterRowId, board.rows)  // Клиент вычисляет дробный order
    },
    operationType: "INSERT_ROW"
  }

  enqueueOperation(diff)
}
```

**Пример**: User нажал кнопку "+ Insert" после row-2

```typescript
{
  rowId: "row-new-abc",
  before: null,
  after: { order: 1.5 },  // Между row-2 (order:1) и row-3 (order:2)
  operationType: "INSERT_ROW"
}
```

#### 2. BFF отправляет запрос в GraphQL API

```typescript
// app/routes/demo/queue/board.$boardId.tsx (action)
export async function action({ request }: { request: Request }) {
  const formData = await request.formData()
  const input = JSON.parse(formData.get("input") as string)

  // Дискриминация: это RowDiff, не TileDiff
  const graphqlInput = {
    imprintId: input.imprintId,
    version: input.version,
    rowDiff: input.diff  // INSERT_ROW diff
  }

  const response = await graphqlRequest<ApplyDiffMutationResponse>(
    APPLY_DIFF_MUTATION,
    { input: graphqlInput }
  )

  return response.applyDiff
}
```

**GraphQL запрос**:
```graphql
mutation ApplyDiff($input: ApplyDiffInput!) {
  applyDiff(input: $input) {
    ok
    latestVersion
    latestImprint { ... }
    latestHistory { ... }  # ← Здесь будут rebalance дифы!
  }
}
```

#### 3. Backend получает INSERT_ROW

```typescript
// api/src/board/board.resolver.ts
@Mutation(() => ApplyDiffResponse)
async applyDiff(@Args('input') input: ApplyDiffInput): Promise<ApplyDiffResponse> {
  const { imprintId, version, rowDiff } = input

  console.log(`Applying diff: ${rowDiff.operationType}`)

  return this.boardStore.applyDiff(imprintId, version, rowDiff)
}
```

#### 4. Backend применяет INSERT_ROW + автоматический rebalance

```typescript
// api/src/board/board.store.ts
applyDiff(imprintId: string, clientVersion: number, diff: Diff): ApplyDiffResponse {
  const imprint = this.imprints.get(imprintId)

  // OCC check
  if (board.version !== clientVersion) {
    return {
      ok: false,
      latestVersion: board.version,
      latestImprint: imprint,
      latestHistory: this.getHistory(imprintId, clientVersion)
    }
  }

  // Применяем INSERT_ROW
  const updatedBoard = this.applyDiffToBoard(board, diff)

  // 🔥 АВТОМАТИЧЕСКИЙ REBALANCE 🔥
  const rebalanceDiffs: RowDiff[] = []

  if (diff.operationType === 'INSERT_ROW') {
    // Проверить, нужен ли rebalance
    const needsRebalance = updatedBoard.rows.some(r => !Number.isInteger(r.order))

    if (needsRebalance) {
      const rebalanced = this.rebalanceRowOrder(updatedBoard.rows)
      rebalanceDiffs.push(...rebalanced)

      // Применить rebalance дифы
      for (const rebalanceDiff of rebalanceDiffs) {
        updatedBoard = this.applyDiffToBoard(updatedBoard, rebalanceDiff)
      }
    }
  }

  // Increment version
  updatedBoard.version++

  // Save to store
  this.updateBoard(imprintId, updatedBoard)

  // Save to history (INSERT_ROW + REORDER_ROW дифы)
  const allDiffs = [diff, ...rebalanceDiffs]
  for (const d of allDiffs) {
    this.addToHistory(imprintId, d, updatedBoard.version)
  }

  return {
    ok: true,
    latestVersion: updatedBoard.version,
    latestImprint: this.getImprint(imprintId),
    latestHistory: allDiffs  // ← Клиент получит ВСЕ дифы!
  }
}
```

**Что происходит внутри rebalanceRowOrder**:

```typescript
private rebalanceRowOrder(rows: Row[]): RowDiff[] {
  const diffs: RowDiff[] = []

  // Сортируем по order
  const sorted = [...rows].sort((a, b) => a.order - b.order)

  // Перенумеровываем к целым числам
  sorted.forEach((row, index) => {
    if (row.order !== index) {
      diffs.push({
        rowId: row.id,
        before: { order: row.order },
        after: { order: index },
        operationType: 'REORDER_ROW'
      })

      // Обновляем row в памяти (для последующих дифов)
      row.order = index
    }
  })

  return diffs
}
```

#### 5. Backend возвращает ответ с ВСЕМИ дифами

```typescript
// Response от GraphQL API
{
  ok: true,
  latestVersion: 6,  // version increment
  latestImprint: {
    board: {
      version: 6,
      rows: [
        { id: "row-1", order: 0, createdAt: "..." },
        { id: "row-2", order: 1, createdAt: "..." },
        { id: "row-new-abc", order: 2, createdAt: "..." },  // ← Новый ряд
        { id: "row-3", order: 3, createdAt: "..." }         // ← Rebalanced!
      ],
      cells: [
        { x: 0, rowId: "row-1", tile: null },
        { x: 1, rowId: "row-1", tile: tile1 },
        // ... cells для row-new-abc (4 пустых ячейки)
        { x: 0, rowId: "row-new-abc", tile: null },
        { x: 1, rowId: "row-new-abc", tile: null },
        { x: 2, rowId: "row-new-abc", tile: null },
        { x: 3, rowId: "row-new-abc", tile: null },
        // ... cells для row-3
      ]
    },
    pool: [...]
  },
  latestHistory: [
    // Оригинальный INSERT_ROW diff
    {
      rowId: "row-new-abc",
      before: null,
      after: { order: 1.5 },
      operationType: "INSERT_ROW"
    },
    // Rebalance diff 1
    {
      rowId: "row-new-abc",
      before: { order: 1.5 },
      after: { order: 2 },
      operationType: "REORDER_ROW"
    },
    // Rebalance diff 2
    {
      rowId: "row-3",
      before: { order: 2 },
      after: { order: 3 },
      operationType: "REORDER_ROW"
    }
  ]
}
```

#### 6. BFF возвращает ответ клиенту

```typescript
// app/routes/demo/queue/board.$boardId.tsx (action)
return response.applyDiff  // Прямо возвращаем ответ от API
```

#### 7. Клиент получает и обрабатывает ответ

```typescript
// app/hooks/useBoardQueue.ts
async function processQueue() {
  // ... отправка operation

  const actionData = await submit(formData, { method: 'post' })

  if (actionData.ok) {
    // ✅ Успех - обновляем состояние
    setServerState({
      board: actionData.latestImprint.board,
      pool: actionData.latestImprint.pool,
      version: actionData.latestVersion
    })

    // Добавляем ВСЕ дифы в историю (включая rebalance)
    for (const diff of actionData.latestHistory) {
      addToHistory(diff)
    }

    // Удаляем operation из очереди
    dequeueOperation()
  } else {
    // ❌ Conflict - очищаем очередь
    clearQueue()

    // Получаем свежее состояние с backend
    setServerState({
      board: actionData.latestImprint.board,
      pool: actionData.latestImprint.pool,
      version: actionData.latestVersion
    })
  }
}
```

**Важно**: Клиент получает **финальное состояние** с уже rebalanced `order` значениями. Он не знает и не должен знать о rebalance логике.

### Визуальная схема Flow

```
┌─────────────────────────────────────────────────────────────────┐
│ КЛИЕНТ                                                          │
│                                                                 │
│ User нажимает "+ Insert"                                        │
│        ↓                                                        │
│ insertRow("row-2")                                              │
│        ↓                                                        │
│ Создает INSERT_ROW diff { order: 1.5 }                         │
│        ↓                                                        │
│ Отправляет в queue                                             │
│        ↓                                                        │
│ processQueue() → submit()                                       │
└─────────────────────────────────────────────────────────────────┘
                            │
                            │ HTTP POST
                            ↓
┌─────────────────────────────────────────────────────────────────┐
│ BFF (React Router Action)                                       │
│                                                                 │
│ Получает FormData                                              │
│        ↓                                                        │
│ Дискриминация Diff → rowDiff                                   │
│        ↓                                                        │
│ GraphQL request (APPLY_DIFF_MUTATION)                          │
└─────────────────────────────────────────────────────────────────┘
                            │
                            │ GraphQL mutation
                            ↓
┌─────────────────────────────────────────────────────────────────┐
│ BACKEND (NestJS GraphQL API)                                   │
│                                                                 │
│ Resolver: applyDiff()                                           │
│        ↓                                                        │
│ Store: applyDiff()                                              │
│        ↓                                                        │
│ 1️⃣ OCC check (version === clientVersion?)                      │
│        ↓                                                        │
│ 2️⃣ Apply INSERT_ROW diff                                       │
│    - Создать Row { id, order: 1.5 }                            │
│    - Создать 4 пустых Cell                                     │
│        ↓                                                        │
│ 3️⃣ 🔥 AUTOMATIC REBALANCE 🔥                                   │
│    - Проверить: есть дробные order?                            │
│    - Да! Запустить rebalanceRowOrder()                         │
│    - Создать REORDER_ROW дифы:                                 │
│      • row-new-abc: 1.5 → 2                                    │
│      • row-3: 2 → 3                                            │
│    - Применить rebalance дифы                                  │
│        ↓                                                        │
│ 4️⃣ Increment version (5 → 6)                                   │
│        ↓                                                        │
│ 5️⃣ Save to history:                                            │
│    - INSERT_ROW diff                                           │
│    - REORDER_ROW diff 1                                        │
│    - REORDER_ROW diff 2                                        │
│        ↓                                                        │
│ 6️⃣ Return response:                                            │
│    {                                                           │
│      ok: true,                                                 │
│      latestVersion: 6,                                         │
│      latestImprint: { board, pool },                           │
│      latestHistory: [INSERT_ROW, REORDER_ROW, REORDER_ROW]    │
│    }                                                           │
└─────────────────────────────────────────────────────────────────┘
                            │
                            │ GraphQL response
                            ↓
┌─────────────────────────────────────────────────────────────────┐
│ BFF                                                             │
│                                                                 │
│ Получает response.applyDiff                                    │
│        ↓                                                        │
│ Возвращает клиенту                                             │
└─────────────────────────────────────────────────────────────────┘
                            │
                            │ HTTP Response
                            ↓
┌─────────────────────────────────────────────────────────────────┐
│ КЛИЕНТ                                                          │
│                                                                 │
│ Получает actionData                                            │
│        ↓                                                        │
│ if (actionData.ok):                                            │
│   - Обновить serverState (board.version = 6)                   │
│   - Добавить ВСЕ дифы в history:                               │
│     • INSERT_ROW { order: 1.5 }                                │
│     • REORDER_ROW { row-new-abc: 2 }                           │
│     • REORDER_ROW { row-3: 3 }                                 │
│   - Dequeue operation                                          │
│        ↓                                                        │
│ useMemo пересчитывает optimistic state                         │
│        ↓                                                        │
│ React re-render с новым порядком рядов                         │
│        ↓                                                        │
│ User видит новый ряд в правильной позиции                      │
└─────────────────────────────────────────────────────────────────┘
```

### Ключевые моменты

1. **Клиент НЕ инициирует rebalance** - он просто отправляет INSERT_ROW
2. **Backend автоматически** решает, нужен ли rebalance и выполняет его
3. **Backend возвращает ВСЕ дифы** (INSERT_ROW + REORDER_ROW) в `latestHistory`
4. **Клиент получает финальное состояние** с rebalanced order значениями
5. **Для пользователя визуально ничего не меняется** - порядок рядов тот же
6. **rowId остаются стабильными** - координаты тайлов не меняются при rebalance

### Почему это правильно?

- ✅ **Клиент не знает о rebalance логике** (separation of concerns)
- ✅ **Backend контролирует integrity данных** (floating-point precision)
- ✅ **Undo/redo работает** (history содержит все дифы, включая rebalance)
- ✅ **Conflict resolution работает** (если version mismatch, клиент получает актуальное состояние с уже примененным rebalance)
- ✅ **Single source of truth** (backend единолично решает, когда делать rebalance)

### Оптимизация rebalance

В нашей текущей реализации rebalance запускается **после каждой INSERT_ROW**, что может быть излишним. В production можно оптимизировать:

```typescript
function needsRebalance(rows: Row[]): boolean {
  for (let i = 0; i < rows.length - 1; i++) {
    const diff = Math.abs(rows[i + 1].order - rows[i].order)

    // Если разница между соседними order < 0.001, пора rebalance
    if (diff < 0.001) {
      return true
    }

    // Или если order не является целым числом
    if (!Number.isInteger(rows[i].order)) {
      return true
    }
  }

  return false
}

// Запускать rebalance только при необходимости
if (needsRebalance(board.rows)) {
  const rebalanceDiffs = rebalanceRowOrder(board.rows)
  // ...
}
```

### Вывод по Rebalance

**Rebalance критично необходим на backend** для долгосрочной стабильности системы. Без него система может "сломаться" после 50-60 вставок в одну область из-за floating-point precision loss.

**На клиенте** rebalance практически не влияет на функциональность - это просто синхронизация `order` значений, которые используются только для сортировки рядов при рендеринге.

**Аналогия**: Rebalance - это как "дефрагментация диска". Система работает и без неё, но со временем накапливаются проблемы, которые могут привести к сбоям. Rebalance держит данные в "чистом" состоянии.

---

## 8. Упрощенная реализация (без REORDER_ROW)

### Решение об упрощении архитектуры

После анализа системы было принято решение **упростить реализацию** путем отказа от fractional ordering и автоматического rebalance. Вместо этого используется более простой подход с целочисленными `order` значениями и пересчетом внутри операций INSERT/REMOVE.

### Мотивация

#### Проблемы с fractional ordering + rebalance:

1. **Избыточная сложность**:
   - Отдельный тип операции `REORDER_ROW`
   - Сложная логика rebalance на backend
   - Множество дифов в истории (INSERT_ROW + N × REORDER_ROW)
   - Потенциальные race conditions между INSERT и REORDER

2. **Баг с дубликатами рядов**:
   При быстром undo/redo одна и та же INSERT_ROW операция отправлялась на backend несколько раз, создавая дубликаты (12 ячеек вместо 4).

   **Причина**: Backend не проверял существование ряда перед INSERT_ROW (отсутствие идемпотентности).

3. **Rebalance не критичен для большинства use cases**:
   - Проблема floating-point precision возникает только после 50-60 вставок в одну область
   - Для типичных сценариев использования это избыточная оптимизация
   - Можно добавить позже как background job если понадобится

### Новая архитектура

#### Ключевые изменения:

1. **Убрана операция REORDER_ROW**:
   ```typescript
   // До
   type RowDiffOperationType = "INSERT_ROW" | "REMOVE_ROW" | "REORDER_ROW"

   // После
   type RowDiffOperationType = "INSERT_ROW" | "REMOVE_ROW"
   ```

2. **Всегда целые order** (не дробные):
   ```typescript
   // Клиент: insertRow()
   let newOrder: number
   if (afterRowId === null) {
     newOrder = 0  // Вставка в начало
   } else {
     const afterRow = board.rows.find(r => r.id === afterRowId)
     newOrder = afterRow.order + 1  // ← Целое число
   }
   ```

3. **Пересчет order внутри INSERT/REMOVE** (атомарная операция):
   ```typescript
   // Backend: INSERT_ROW
   function applyRowDiff(board: Board, diff: RowDiff): Board {
     if (diff.operationType === 'INSERT_ROW' && diff.after) {
       // ✅ 1. Идемпотентность - проверить существование
       const rowExists = board.rows.some(r => r.id === diff.rowId)
       if (rowExists) {
         console.log(`Row ${diff.rowId} already exists, skipping`)
         return board
       }

       const newRow: Row = {
         id: diff.rowId,
         order: diff.after.order,
         createdAt: new Date().toISOString()
       }

       // ✅ 2. Пересчитать order всех затронутых рядов
       const updatedRows = board.rows.map(row => {
         if (row.order >= newRow.order) {
           return { ...row, order: row.order + 1 }  // Сдвинуть на +1
         }
         return row
       })

       // ✅ 3. Добавить новый ряд
       updatedRows.push(newRow)
       updatedRows.sort((a, b) => a.order - b.order)

       // ✅ 4. Создать 4 пустых ячейки
       const newCells: Cell[] = [...]

       return { ...board, rows: updatedRows, cells: [...board.cells, ...newCells] }
     }
   }
   ```

4. **Аналогично для REMOVE_ROW**:
   ```typescript
   // Backend: REMOVE_ROW
   if (diff.operationType === 'REMOVE_ROW' && diff.before) {
     // ✅ 1. Идемпотентность
     const rowExists = board.rows.some(r => r.id === diff.rowId)
     if (!rowExists) return board

     // ✅ 2. Получить order удаляемого ряда
     const removedRow = board.rows.find(r => r.id === diff.rowId)!
     const removedOrder = removedRow.order

     // ✅ 3. Удалить ряд и пересчитать order
     const updatedRows = board.rows
       .filter(r => r.id !== diff.rowId)
       .map(row => {
         if (row.order > removedOrder) {
           return { ...row, order: row.order - 1 }  // Сдвинуть на -1
         }
         return row
       })
       .sort((a, b) => a.order - b.order)

     // ✅ 4. Удалить cells и переместить tiles в pool
     // ...
   }
   ```

### Преимущества упрощения

1. ✅ **Меньше кода** - удалено ~100 строк rebalance логики
2. ✅ **Меньше дифов** - 1 диф вместо 4+ в истории
3. ✅ **Проще undo/redo** - не нужно обрабатывать REORDER_ROW
4. ✅ **Нет race conditions** - атомарные операции
5. ✅ **Легче добавить идемпотентность** - одна проверка в INSERT/REMOVE
6. ✅ **Сохраняем Stable Row IDs** - rowId не меняется (ключевое преимущество)
7. ✅ **Решает проблему с дубликатами** - идемпотентные операции

### Сравнение: До vs После

#### До (с REORDER_ROW):
```
Client: INSERT_ROW { order: 1.5 }  // Дробный order
  ↓
Backend:
  1. Apply INSERT_ROW (создает row с order: 1.5)
  2. Run rebalance (создает REORDER_ROW дифы)
  3. Apply REORDER_ROW × N
  ↓
History: [INSERT_ROW, REORDER_ROW, REORDER_ROW, ...]
```

**Проблемы**:
- 4+ дифа в истории
- Сложная логика rebalance
- Race conditions между INSERT и REORDER
- Отсутствие идемпотентности → дубликаты рядов

#### После (без REORDER_ROW):
```
Client: INSERT_ROW { order: 2 }  // Целый order
  ↓
Backend:
  1. Check idempotency (row exists?)
  2. Apply INSERT_ROW:
     - Создать новый row
     - Пересчитать order (все rows >= 2 сдвинуть на +1)
     - Создать cells
  ↓
History: [INSERT_ROW]
```

**Преимущества**:
- 1 диф в истории (вместо 4+)
- Простая логика (нет rebalance)
- Атомарная операция (нет race conditions)
- Идемпотентность встроена → нет дубликатов

### Влияние на Undo/Redo

#### До (сложно):
```typescript
// Undo INSERT_ROW требует обработки всех REORDER_ROW
history.past = [
  INSERT_ROW { rowId: "row-new", order: 1.5 },
  REORDER_ROW { rowId: "row-new", order: 1.5 → 2 },
  REORDER_ROW { rowId: "row-3", order: 2 → 3 }
]

// При undo нужно обработать все 3 дифа
```

#### После (просто):
```typescript
// Undo INSERT_ROW = один инвертированный diff
history.past = [
  INSERT_ROW { rowId: "row-new", order: 2 }
]

// При undo:
const invertedDiff = {
  rowId: "row-new",
  before: { order: 2 },
  after: null,
  operationType: "INSERT_ROW"  // operationType не меняется
}

// Backend применит REMOVE_ROW логику (пересчитает order автоматически)
```

### Потенциальные вопросы

#### "А что если пользователь вставит 1000+ рядов?"

**Ответ**: В нашем упрощенном подходе мы используем целые order, поэтому:
- При INSERT_ROW order=5, все ряды с order>=5 сдвинутся на +1
- Нет floating-point precision loss (так как используем целые числа)
- Проблема fractional ordering не актуальна

```typescript
rows: [
  { id: "row-1", order: 0 },
  { id: "row-2", order: 1 },
  // ... 1000 рядов
  { id: "row-1002", order: 1001 }
]
```

Никаких проблем - целые числа не теряют точность.

#### "Производительность пересчета order?"

**Ответ**:
```typescript
// O(n) операция, где n = количество рядов
updatedRows = board.rows.map(row => {
  if (row.order >= newRow.order) {
    return { ...row, order: row.order + 1 }
  }
  return row
})
```

Для типичного случая (10-50 рядов) это мгновенно.

Если в будущем понадобится оптимизация:
- Можно пересчитывать только затронутые ряды (order >= insertOrder)
- Можно использовать indexed structure на backend

### Откат на fractional ordering

Если в будущем потребуется вернуть fractional ordering:

1. Добавить REORDER_ROW обратно в типы
2. Изменить insertRow() клиента на fractional order
3. Добавить rebalance логику на backend
4. Обновить документацию

Но скорее всего это не понадобится.

### Заключение по упрощению

Упрощенная реализация:
- ✅ Решает проблему с дубликатами (идемпотентность)
- ✅ Упрощает код (меньше типов операций, меньше логики)
- ✅ Сохраняет Stable Row IDs (ключевое преимущество)
- ✅ Не теряет функциональность

**Trade-off**: Потеряли оптимизацию (rebalance), но получили простоту и надежность.

---

## 9. Будущие улучшения

### Auto-rebase для PLACE_TILE

Сейчас при version mismatch вся очередь очищается. Можно реализовать auto-rebase:

```typescript
function canAutoRebase(diff: TileDiff, latestBoard: Board): boolean {
  if (diff.operationType !== "PLACE_TILE" || !diff.after) {
    return false
  }

  // Проверить, что целевой ряд существует
  const targetRow = latestBoard.rows.find(r => r.id === diff.after!.position.rowId)
  if (!targetRow) return false  // Ряд удален → conflict

  // Проверить, что ячейка пустая
  const targetCell = latestBoard.cells.find(c =>
    c.x === diff.after!.position.x &&
    c.rowId === diff.after!.position.rowId
  )
  if (targetCell?.tile !== null) return false  // Ячейка занята → conflict

  return true  // ✅ Auto-rebase возможен!
}
```

**Результат**: User B может разместить тайл на `rowId="row-2"` даже если User A вставил новый ряд, потому что `rowId` стабилен.

### Оптимизация rebalance

Сейчас rebalance запускается после каждой INSERT_ROW. Можно оптимизировать:

- Запускать rebalance только когда `order` становятся очень дробными (например, `order < 0.001`)
- Batch rebalance для множественных INSERT_ROW операций
- Client-side prediction для rebalance результатов

---

## 9. Заключение

**Stable Row IDs** решает все проблемы динамической системы координат:

- ✅ Стабильные координаты при вставке/удалении рядов
- ✅ Undo/redo работает корректно
- ✅ Auto-rebase возможен для неконфликтующих операций
- ✅ Версионный контроль работает как раньше
- ✅ Production-ready решение

**Альтернативы** (Fractional Coordinates, Relative Positioning) имеют существенные недостатки:
- Fractional: числовая нестабильность, массовый rebalance
- Relative: сложность реализации, потеря версионного контроля

**Industry adoption**: Notion, Figma, Google Docs используют similar подход с stable IDs для блоков/объектов.

---

## 10. Справочные ссылки

### Внутренние документы
- [План реализации](/Users/mstarostenko/.claude/plans/polymorphic-snuggling-feather.md)
- [Types: Board](/app/types/board.ts)
- [Types: Diff](/app/types/diff.ts)
- [Utils: Diff Engine](/app/utils/diff.ts)
- [Hook: useBoardQueue](/app/hooks/useBoardQueue.ts)
- [Component: Board](/app/components/board/Board.tsx)
- [Backend: Store](/api/src/board/board.store.ts)
- [Backend: Schema](/api/src/board/schema.graphql)

### Внешние ресурсы
- [Fractional Indexing](https://www.figma.com/blog/realtime-editing-of-ordered-sequences/)
- [CRDT for Text Editors](https://josephg.com/blog/crdts-go-brrr/)
- [Notion's Block System](https://www.notion.so/help/guides/notion-for-developers)

---

**Авторы**: Development Team
**Дата последнего обновления**: Декабрь 2025
**Версия документа**: 1.0
