# Исправление Race Condition в Queue-based Optimistic UI

## Проблема

### Симптомы
При быстром добавлении нескольких операций (например, 5-10 items подряд) возникали конфликты версий:
- Несколько операций отправлялись с одинаковой версией (например, version: 162)
- Сервер отклонял последующие операции с ошибкой конфликта версий
- Пользователь видел toast с сообщением о конфликте
- Очередь очищалась, теряя все pending операции

### Логи проблемы
```
[useTodoQueue] processOperation: {versionUsed: 162, operationId: 'op1'}
[useTodoQueue] processOperation: {versionUsed: 162, operationId: 'op2'}  ← ОДИНАКОВАЯ ВЕРСИЯ!

[BFF Action] Received request: { version: 162, itemId: 'op1' }
[BFF Action] Received request: { version: 162, itemId: 'op2' }

[applyDiffToList] v162 -> v163  ← op1 успешен
[applyDiff] Expected: 162, Current: 163  ← op2 КОНФЛИКТ!

[useTodoQueue] SUCCESS: {oldVersion: 162, newVersion: 162}  ← Странно!
[useTodoQueue] VERSION DID NOT INCREMENT!
```

### Корневая причина

Было **две независимые проблемы**:

#### 1. Race Condition в Queue Processor (React State Batching)

React 19 batching и асинхронные state updates создавали критическое окно, где:

```typescript
// T0: Пользователь добавляет op1
setQueue([op1: PENDING])

// T0.1: Пользователь добавляет op2
setQueue([op1: PENDING, op2: PENDING])

// T1: React batching - оба обновления в одном рендере
queue = [op1: PENDING, op2: PENDING]

// T2: useEffect запускается
const hasProcessing = queue.some(op => op.status === 'PROCESSING')  // false
processOperation(op1) вызывается

// T3: processOperation(op1) выполняется
setQueue(пометить op1 как PROCESSING)  // ASYNC - еще не committed!
fetcher.submit(op1)  // SYNC - срабатывает немедленно!

// T3.5: [КРИТИЧЕСКОЕ ОКНО]
// setQueue вызван, но еще НЕ committed в React state
// fetcher.submit вызван, но fetcher.state еще НЕ обновлен
// Оба изменения видны только в следующем рендере

// T4: useEffect запускается СНОВА
// Почему? fetcher.submit() изменил зависимость useEffect
// НО: Оба state update еще не committed!

queue = [op1: PENDING, op2: PENDING]  // ← STALE! op1 должен быть PROCESSING
const hasProcessing = queue.some(...)  // ← false (НЕПРАВИЛЬНО!)
isProcessing = fetcher.state !== 'idle'  // ← false (НЕ ОБНОВЛЕН!)

// T5: processOperation(op2) вызывается ПРЕЖДЕВРЕМЕННО
// Оба запроса теперь в полете с version: 162!
```

**Ключевая проблема**: Мы полагались на **асинхронный React state** для синхронизации, что не работает в критических окнах.

#### 2. Stale fetcher.data (Повторная обработка)

React Router сохраняет `fetcher.data` между операциями. Response Watcher зависел от `queue`, поэтому:

```typescript
// Response Watcher: useEffect(..., [fetcher.state, fetcher.data, queue])

// T1: op1 завершается, fetcher.data = { ok: true, version: 2 }
// Response Watcher обрабатывает response

// T2: setQueue удаляет op1 из очереди
// queue изменился!

// T3: Response Watcher запускается СНОВА
// fetcher.data ВСЕГДА ЕЩЕ = { ok: true, version: 2 } (старые данные!)
// Но processingOp = null (очередь уже обработана)

// Результат: "[Response Watcher] STALE DATA" warning
// Хуже: могли обработать старый response повторно, перезаписав новый state
```

---

## Решение

### Изменение 1: Синхронный Ref Guard в Queue Processor

**Файл**: `app/hooks/useTodoQueue.ts`

**До**:
```typescript
useEffect(() => {
    const pendingOps = queue.filter((op) => op.status === "PENDING")

    // Проверки в неправильном порядке!
    if (isProcessing || pendingOps.length === 0) {
        return
    }

    // Проверка hasProcessing использует STALE state
    const hasProcessing = queue.some((op) => op.status === "PROCESSING")
    if (hasProcessing) {
        return
    }

    processOperation(pendingOps[0])
}, [queue, isProcessing])
```

**После**:
```typescript
const processingOpRef = React.useRef<string | null>(null)

useEffect(() => {
    const pendingOps = queue.filter((op) => op.status === "PENDING")

    // 1. Проверяем ref guard ПЕРВЫМ (синхронно!)
    if (processingOpRef.current !== null) {
        console.log("[BLOCKED by ref guard]")
        return
    }

    // 2. Затем другие проверки
    if (pendingOps.length === 0) {
        return
    }

    if (isProcessing) {
        return
    }

    // 3. Устанавливаем ref guard НЕМЕДЛЕННО (синхронно!)
    processingOpRef.current = pendingOps[0].id

    // 4. Теперь безопасно обработать операцию
    processOperation(pendingOps[0])
}, [queue, isProcessing])
```

**Почему это работает**:
- `useRef` обновляется **синхронно** (мгновенно)
- Даже если `fetcher.submit()` вызовет re-render, ref guard уже установлен
- Следующий запуск useEffect сразу увидит `processingOpRef.current !== null` и выйдет
- Нет критического окна!

**Очистка ref guard**:
```typescript
// После SUCCESS
processingOpRef.current = null  // Разрешить следующую операцию

// После CONFLICT
processingOpRef.current = null  // Разрешить retry

// После ERROR
processingOpRef.current = null  // Разрешить recovery
```

### Изменение 2: Дедупликация Response в Response Watcher

**До**:
```typescript
useEffect(() => {
    if (fetcher.state !== 'idle' || !fetcher.data) {
        return
    }

    const response = fetcher.data
    const processingOp = queue.find(op => op.status === 'PROCESSING')

    if (!processingOp) {
        // Может быть stale data, но нет защиты от повторной обработки
        return
    }

    // Обрабатываем response...
}, [fetcher.state, fetcher.data, queue])  // ← queue вызывает лишние срабатывания!
```

**После**:
```typescript
const lastProcessedResponseRef = React.useRef<string | null>(null)

useEffect(() => {
    if (fetcher.state !== 'idle' || !fetcher.data) {
        return
    }

    const response = fetcher.data
    const processingOp = queue.find(op => op.status === 'PROCESSING')

    // Генерируем уникальный ID для response
    const responseId = `${processingOp?.id || 'none'}-${response?.ok}-${response?.latestList?.version}`

    // Проверяем, не обработали ли мы уже этот response
    if (lastProcessedResponseRef.current === responseId) {
        console.warn("[DUPLICATE - already processed]")
        return
    }

    if (!processingOp) {
        console.warn("[STALE DATA]")
        return
    }

    // Отмечаем response как обработанный
    lastProcessedResponseRef.current = responseId

    // Обрабатываем response...
}, [fetcher.state, fetcher.data])  // ← Убрали queue из зависимостей!
```

**Почему это работает**:
- `responseId` создается из уникальной комбинации operation + result
- Если useEffect запускается снова с тем же `fetcher.data`, дедупликация блокирует обработку
- Убрали `queue` из зависимостей, чтобы избежать лишних срабатываний
- `processingOp` находится из **текущего** queue при каждом запуске (не stale)

### Изменение 3: latestVersionRef для синхронного доступа

**Уже было ранее**, но важно для полноты картины:

```typescript
const latestVersionRef = React.useRef(initialList.version)

// В processOperation используем ref вместо state
const input: ApplyTodoDiffInput = {
    listId,
    version: latestVersionRef.current,  // ← Всегда актуальная версия!
    diff: operation.diff,
}

// После SUCCESS обновляем ref синхронно
if (response.ok && response.latestList) {
    setList(response.latestList)  // Async state update
    latestVersionRef.current = response.latestList.version  // Sync ref update
}
```

---

## Как теперь работает

### Успешный сценарий (5 операций подряд)

```
T0: Пользователь добавляет op1, op2, op3, op4, op5

T1: React batching - queue = [op1, op2, op3, op4, op5: PENDING]

T2: Queue Processor запускается
    processingOpRef.current = null  ✓
    pendingOps.length = 5  ✓
    isProcessing = false  ✓

    processingOpRef.current = 'op1'  ← Установлен синхронно!
    processOperation(op1)
        → setQueue(op1: PROCESSING)
        → fetcher.submit(version: 1)  ← Вызывает re-render

T3: Queue Processor запускается СНОВА (из-за fetcher.submit)
    processingOpRef.current = 'op1'  ← УЖЕ УСТАНОВЛЕН!
    → return  ← BLOCKED by ref guard  ✓✓✓

T4: fetcher.state переходит в 'submitting'
    Queue Processor запускается
    processingOpRef.current = 'op1'  ← Всё ещё заблокирован
    → return

T5: Server обрабатывает op1, возвращает { ok: true, version: 2 }
    fetcher.state = 'idle', fetcher.data = { ok: true, version: 2 }

T6: Response Watcher запускается
    responseId = 'op1-true-2'
    lastProcessedResponseRef.current = null  ✓ (первый раз)
    processingOp = op1  ✓

    lastProcessedResponseRef.current = 'op1-true-2'  ← Отмечен
    setList(version: 2)  ← Async
    latestVersionRef.current = 2  ← Sync!
    setQueue(удалить op1)
    processingOpRef.current = null  ← Очищен!

T7: Queue Processor запускается (queue изменился)
    processingOpRef.current = null  ✓
    pendingOps = [op2, op3, op4, op5]  ✓
    isProcessing = false  ✓

    processingOpRef.current = 'op2'
    processOperation(op2)
        → fetcher.submit(version: 2)  ← Правильная версия!

T8: Response Watcher может сработать снова (зависимость от fetcher.data)
    responseId = 'op2-true-3'  ← Новый ID
    lastProcessedResponseRef.current = 'op1-true-2'  ← Старый ID
    → Не равны, продолжаем  ✓

[Цикл повторяется для op2, op3, op4, op5...]
```

### Результат

Последовательные версии без конфликтов:
```
[Server] ADD_ITEM: v1 -> v2
[Server] ADD_ITEM: v2 -> v3
[Server] ADD_ITEM: v3 -> v4
[Server] ADD_ITEM: v4 -> v5
[Server] ADD_ITEM: v5 -> v6
```

---

## Схема на псевдографике

### ДО исправления (Race Condition)

```
User Actions:     Add(op1)   Add(op2)
                     │          │
                     └──────┬───┘
                            │
React Batching:      queue=[op1, op2: PENDING]
                            │
                     ┌──────┴──────┐
                     │  useEffect  │
                     │   (Queue    │
                     │  Processor) │
                     └──────┬──────┘
                            │
                    hasProcessing=false ❌ (stale!)
                            │
                     ┌──────┴──────┐
                     │             │
            processOperation(op1)  │
                     │             │
         setQueue(op1:PROCESSING)  │  ← Async, не committed!
         fetcher.submit(v:162) ────┼──► Triggers re-render
                                   │
                            ┌──────┴──────┐
                            │  useEffect  │
                            │   (Queue    │  ← Re-runs IMMEDIATELY
                            │  Processor) │
                            └──────┬──────┘
                                   │
                    queue=[op1:PENDING, op2:PENDING] ❌ (stale!)
                    hasProcessing=false ❌
                    isProcessing=false ❌
                                   │
                     processOperation(op2) ❌
                                   │
                     fetcher.submit(v:162) ❌ SAME VERSION!
                                   │
                     ┌─────────────┴─────────────┐
                     │                           │
                     ▼                           ▼
            Server: v162->v163 ✓         Server: CONFLICT! ❌
            (op1 success)                (op2 rejected)
                     │
                     └──► User sees conflict toast 💥
```

### ПОСЛЕ исправления (Ref Guard + Deduplication)

```
User Actions:     Add(op1)   Add(op2)
                     │          │
                     └──────┬───┘
                            │
React Batching:      queue=[op1, op2: PENDING]
                            │
                     ┌──────┴──────┐
                     │  useEffect  │
                     │   (Queue    │
                     │  Processor) │
                     └──────┬──────┘
                            │
              processingOpRef.current=null ✓
              pendingOps.length=2 ✓
              isProcessing=false ✓
                            │
              processingOpRef.current='op1' ✓ (SYNC!)
                            │
                     processOperation(op1)
                            │
         setQueue(op1:PROCESSING) ← Async
         fetcher.submit(v:1) ─────► Triggers re-render
                            │
                     ┌──────┴──────┐
                     │  useEffect  │
                     │   (Queue    │  ← Re-runs
                     │  Processor) │
                     └──────┬──────┘
                            │
              processingOpRef.current='op1' ✓ (already set!)
                            │
                    ╔═══════╧═══════╗
                    ║  BLOCKED by   ║
                    ║   ref guard   ║  ✓✓✓
                    ╚═══════════════╝
                            │
                        return ✓
                            │
                    [Wait for op1...]
                            │
                     ┌──────┴──────┐
                     │  Response   │
                     │   Watcher   │
                     └──────┬──────┘
                            │
         responseId='op1-true-2'
         lastProcessedResponseRef.current=null ✓
         processingOp='op1' ✓
                            │
         lastProcessedResponseRef.current='op1-true-2' ✓
         latestVersionRef.current=2 ✓ (SYNC!)
         setQueue(remove op1)
         processingOpRef.current=null ✓ (cleared!)
                            │
                     ┌──────┴──────┐
                     │  useEffect  │
                     │   (Queue    │  ← op2 starts
                     │  Processor) │
                     └──────┬──────┘
                            │
              processingOpRef.current=null ✓
              pendingOps=[op2] ✓
              isProcessing=false ✓
                            │
              processingOpRef.current='op2' ✓
                            │
                     processOperation(op2)
                            │
              fetcher.submit(v:2) ✓ CORRECT VERSION!
                            │
                            ▼
                     Server: v2->v3 ✓
                            │
                            ✓ SUCCESS! No conflicts! 🎉
```

---

## Ключевые принципы

### 1. Используйте Refs для синхронной координации
```typescript
// ❌ ПЛОХО: Async state - race condition
const [isProcessing, setIsProcessing] = useState(false)
setIsProcessing(true)  // Committed LATER
someOperation()

// ✅ ХОРОШО: Sync ref - immediate
const processingRef = useRef(false)
processingRef.current = true  // Available IMMEDIATELY
someOperation()
```

### 2. Проверяйте ref guards ПЕРВЫМИ
```typescript
useEffect(() => {
    // ✅ ПРАВИЛЬНЫЙ порядок проверок:
    if (refGuard.current !== null) return  // 1. Sync guard first!
    if (pendingOps.length === 0) return    // 2. Basic validation
    if (asyncState.isProcessing) return    // 3. Async checks last

    // Теперь безопасно обрабатывать
    refGuard.current = id
    process()
}, [deps])
```

### 3. Дедуплицируйте побочные эффекты
```typescript
const lastProcessedRef = useRef(null)

useEffect(() => {
    const id = generateUniqueId(data)

    if (lastProcessedRef.current === id) {
        return  // Already processed
    }

    lastProcessedRef.current = id
    processSideEffect(data)
}, [data])
```

### 4. Минимизируйте зависимости useEffect
```typescript
// ❌ ПЛОХО: queue вызывает лишние срабатывания
useEffect(() => {
    const item = queue.find(...)
    processItem(item)
}, [queue, otherDeps])

// ✅ ХОРОШО: queue читается, но не зависимость
useEffect(() => {
    const item = queue.find(...)  // Reads current queue
    processItem(item)
    // eslint-disable-next-line react-hooks/exhaustive-deps
}, [otherDeps])  // Only re-run when necessary
```

---

## Файлы с изменениями

1. **`app/hooks/useTodoQueue.ts`**
   - Добавлены refs: `processingOpRef`, `lastProcessedResponseRef`
   - Queue Processor: ref guard проверяется первым
   - Response Watcher: дедупликация + удалён `queue` из зависимостей

2. **`app/routes/demo/queue/todolist.tsx`**
   - Добавлена BFF action с GraphQL вызовом
   - shouldRevalidate всегда возвращает `false`

3. **`api/src/todolist/todolist.store.ts`**
   - Добавлены диагностические логи (опционально)

---

## Тестирование

### Сценарий: Быстрое добавление 10 items

**Ожидаемые логи** (SUCCESS):
```
[Queue Processor] Setting ref guard: op1
[useTodoQueue] processOperation: {versionUsed: 1}
[Queue Processor] BLOCKED by ref guard: op1  ← Защита работает!
[Response Watcher] Fired: {responseId: 'op1-true-2'}
[useTodoQueue] SUCCESS: {oldVersion: 1, newVersion: 2}
[Queue Processor] Clearing ref (SUCCESS)

[Queue Processor] Setting ref guard: op2
[useTodoQueue] processOperation: {versionUsed: 2}  ← Правильная версия!
[Queue Processor] BLOCKED by ref guard: op2
[Response Watcher] Fired: {responseId: 'op2-true-3'}
[useTodoQueue] SUCCESS: {oldVersion: 2, newVersion: 3}
...
```

**Server-side логи**:
```
[applyDiffToList] ADD_ITEM: v1 -> v2
[applyDiffToList] ADD_ITEM: v2 -> v3
[applyDiffToList] ADD_ITEM: v3 -> v4
...
```

### Критерии успеха

- ✅ Нет `VERSION DID NOT INCREMENT!` errors
- ✅ Нет conflict toasts
- ✅ Последовательные версии (1→2→3→4...)
- ✅ Все items добавлены успешно
- ✅ `[BLOCKED by ref guard]` warnings появляются (это нормально!)
- ✅ `[DUPLICATE]` warnings могут появляться (защита работает)

---

## Итог

Проблема возникла из-за **фундаментального несоответствия** между:
- **Синхронной природой** обработки очереди (должна быть one-at-a-time)
- **Асинхронной природой** React state updates

**Решение**: Использовать **синхронные примитивы** (`useRef`) для координации + дедупликация для idempotency.

Это паттерн применим к любой ситуации, где:
- Нужна строгая последовательность операций
- React state batching создаёт race conditions
- Побочные эффекты должны выполняться ровно один раз

**Дата решения**: 2025-12-04
**Версии**: React 19, React Router v7, useFetcher
