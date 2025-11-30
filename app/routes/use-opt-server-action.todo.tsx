import { useEffect, useState } from "react";
import { v4 as uuid } from "uuid";
import { Route } from "./+types/use-opt-server-action.todo";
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

// Компонент для каждой оптимистичной задачи с собственным fetcher
function OptimisticTask({ task }: { task: { id: string; title: string } }) {
  const fetcher = useFetcher();

  useEffect(() => {
    // Отправляем запрос при монтировании
    const formData = new FormData();
    formData.append("title", task.title);

    fetcher.submit(formData, {
      method: "post",
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <li key={task.id}>
      {task.title}
      <span style={{ marginLeft: 8, opacity: 0.5 }}>
        {fetcher.state === "submitting" ? "(sending...)" : "(loading...)"}
      </span>
    </li>
  );
}

export default function TasksPage() {
  const { tasks } = useLoaderData<typeof loader>();

  const [title, setTitle] = useState("");
  // Локальное состояние для оптимистичных задач
  const [optimisticTasks, setOptimisticTasks] = useState<
    Array<{ id: string; title: string }>
  >([]);

  // Автоматически удаляем оптимистичные задачи, которые уже есть в реальном списке
  useEffect(() => {
    setOptimisticTasks((prev) =>
      prev.filter((optimistic) =>
        !tasks.some((realTask) => realTask.title === optimistic.title)
      )
    );
  }, [tasks]);

  function handleAddTask() {
    if (!title.trim()) return;

    const optimisticTask = {
      id: "temp-" + Date.now(),
      title: title.trim(),
    };

    // Мгновенно добавляем задачу в UI
    setOptimisticTasks((prev) => [...prev, optimisticTask]);
    setTitle("");
  }

  return (
    <div style={{ padding: 24 }}>
      <h1>Tasks</h1>

      <ul>
        {/* Реальные задачи */}
        {tasks.map((task) => (
          <li key={task.id}>{task.title}</li>
        ))}
        {/* Оптимистичные задачи с собственными fetchers */}
        {optimisticTasks.map((task) => (
          <OptimisticTask key={task.id} task={task} />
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
