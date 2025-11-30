import { useEffect, useState } from "react";
import { v4 as uuid } from "uuid";
import { Route } from "./+types/remixboard.$boardId";
import {
  ActionFunctionArgs,
  redirect,
  useFetcher,
  useLoaderData,
} from "react-router";

/* ---------------------------------------------------
   SERVER SIDE: LOADER
---------------------------------------------------- */

export async function loader({ request }: Route.LoaderArgs) {
  // Обычно тут запрос к API или базе данных
  const tasks = await fakeDb.getAllTasks();

  return { tasks };
}

/* ---------------------------------------------------
   SERVER SIDE: ACTION (CREATE TASK)
---------------------------------------------------- */

export async function action({ request }: ActionFunctionArgs) {
  const form = await request.formData();
  const title = form.get("title");

  if (typeof title !== "string" || !title.trim()) {
    return new Response(JSON.stringify({ error: "Title is required" }), {
      status: 400,
      headers: { "Content-Type": "application/json" },
    });
  }

  // Создаём задачу в реальном API
  await fakeDb.createTask({
    id: uuid(),
    title,
  });

  // После создания возвращаем null
  // React Router автоматически перезапросит loader и обновит данные
  return null;
}

/* ---------------------------------------------------
   CLIENT SIDE: COMPONENT
---------------------------------------------------- */

export default function TasksPage() {
  const { tasks } = useLoaderData<typeof loader>();
  const fetcher = useFetcher();

  const [title, setTitle] = useState("");
  // Локальное состояние для оптимистичных задач
  const [optimisticTasks, setOptimisticTasks] = useState<
    Array<{ id: string; title: string }>
  >([]);

  // Синхронизируем с загруженными данными
  useEffect(() => {
    if (fetcher.state === "idle") {
      setOptimisticTasks([]);
    }
  }, [fetcher.state]);

  // Комбинируем реальные задачи с оптимистичными
  const displayedTasks = [...tasks, ...optimisticTasks];

  function handleAddTask() {
    if (!title.trim()) return;

    const optimisticTask = {
      id: "temp-" + Date.now(),
      title: title.trim(),
    };

    // Мгновенно добавляем задачу в UI
    setOptimisticTasks((prev) => [...prev, optimisticTask]);

    const formData = new FormData();
    formData.append("title", title.trim());

    fetcher.submit(formData, {
      method: "post",
    });

    setTitle("");
  }

  return (
    <div style={{ padding: 24 }}>
      <h1>Tasks</h1>

      <ul>
        {displayedTasks.map((task) => (
          <li key={task.id}>
            {task.title}
            {task.id.startsWith("temp-") && (
              <span style={{ marginLeft: 8, opacity: 0.5 }}>(pending...)</span>
            )}
          </li>
        ))}
      </ul>

      <div>
        <input
          name="title"
          type="text"
          value={title}
          placeholder="New task"
          onChange={(e) => setTitle(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && handleAddTask()}
        />
        <button onClick={handleAddTask} disabled={!title.trim()}>
          Add task
        </button>
      </div>
    </div>
  );
}

/* ---------------------------------------------------
   FAKE IN-MEMORY DATABASE FOR DEMO
---------------------------------------------------- */

const fakeDb = {
  _tasks: [
    { id: "1", title: "First task" },
    { id: "2", title: "Second task" },
  ],

  async getAllTasks() {
    await wait(200); // эмуляция сети
    return [...this._tasks];
  },

  async createTask(task: { id: string; title: string }) {
    await wait(3000); // эмуляция сети
    this._tasks.push(task);
  },
};

function wait(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}
