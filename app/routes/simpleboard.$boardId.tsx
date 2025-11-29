/**
 * Board page route
 * Displays the board and tile explorer for collaborative tile management
 */

import { useEffect, useOptimistic, useState, useTransition } from "react";
import type { Route } from "./+types/board.$boardId";

// Action: Handle mutations (applyDiff, undo, redo)
// export async function action({ request }: Route.ActionArgs) {
//   const formData = await request.formData();
//   const intent = formData.get("intent") as string;

//   // All intents use applyDiff mutation (including undo/redo)
//   if (intent === "applyDiff" || intent === "undo" || intent === "redo") {
//     console.log("catched it!");
//   }

//   return data({ error: "Invalid intent" }, { status: 400 });
// }

async function getTodos() {
  const response = await fetch("http://localhost:8090/api/todos");
  return await response.json();
}

async function addTodo(text) {
  console.log("pseudoserver", text);
  const response = await fetch("http://localhost:8090/api/todos", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ text }),
  });
  if (!response.ok) {
    throw new Error("Failed to add todo");
  }
  return await response.json();
}

export default function SimpleBoardPage({ params }: Route.ComponentProps) {
  const [todos, setTodos] = useState([]);
  const [newTodo, setNewTodo] = useState("");

  const [optimisticTodos, setOptimisticTodos] = useOptimistic(
    todos,
    (state, text) => {
      return [...state, { id: Math.random().toString(36).slice(2), text }];
    },
  );
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    getTodos().then(setTodos);
  }, []);

  function addNewTodo() {
    // biome-ignore lint/suspicious/noConsole: Demo logging
    console.log("addNewTodo(): Adding todo:", newTodo);
    startTransition(async () => {
      setOptimisticTodos(newTodo);
      await addTodo(newTodo);
      setTodos(await getTodos());
      setNewTodo("");
    });
  }

  // Determine which todos are pending (in optimisticTodos but not in todos)
  const serverTodoIds = new Set(todos.map((t) => t.id));
  const pendingTodoIds = new Set(
    optimisticTodos.filter((t) => !serverTodoIds.has(t.id)).map((t) => t.id)
  );

  // biome-ignore lint/suspicious/noConsole: Demo logging
  console.log("🔷 Render state:", {
    serverTodos: todos.length,
    optimisticTodos: optimisticTodos.length,
    pendingCount: pendingTodoIds.size,
    isPending,
  });

  return (
    <div style={{ padding: "20px", maxWidth: "600px", margin: "0 auto" }}>
      <h1>Todos - Original useOptimistic</h1>
      <p style={{ color: "#666", fontSize: "14px", marginBottom: "20px" }}>
        Your original example with styles and debug info
      </p>

      <ul style={{ listStyle: "none", padding: 0, marginBottom: "20px" }}>
        {optimisticTodos.map((todo) => {
          const isPendingTodo = pendingTodoIds.has(todo.id);
          return (
            <li
              key={todo.id}
              style={{
                padding: "10px",
                marginBottom: "8px",
                background: isPendingTodo ? "#fff3cd" : "#f5f5f5",
                borderRadius: "4px",
                opacity: isPendingTodo ? 0.7 : 1,
                borderLeft: isPendingTodo ? "3px solid #ffc107" : "none",
              }}
            >
              {todo.text}
              {isPendingTodo && (
                <span style={{ marginLeft: "8px", fontSize: "12px", color: "#856404" }}>
                  (saving...)
                </span>
              )}
            </li>
          );
        })}
      </ul>

      <div style={{ display: "flex", gap: "8px", marginBottom: "20px" }}>
        <input
          type="text"
          value={newTodo}
          onChange={(e) => setNewTodo(e.target.value)}
          onKeyUp={(e) => {
            if (e.key === "Enter" && newTodo.trim()) {
              // biome-ignore lint/suspicious/noConsole: Demo logging
              console.log("Adding todo:", newTodo);
              addNewTodo();
            }
          }}
          placeholder="Enter a new todo and press Enter..."
          style={{
            flex: 1,
            padding: "8px 12px",
            border: "1px solid #ddd",
            borderRadius: "4px",
            fontSize: "14px",
          }}
        />
      </div>

      <div
        style={{
          marginTop: "20px",
          padding: "12px",
          background: "#f0f8ff",
          borderRadius: "4px",
          fontSize: "12px",
        }}
      >
        <strong>State:</strong>
        <ul style={{ margin: "8px 0 0 0", paddingLeft: "20px" }}>
          <li>isPending: {isPending ? "true" : "false"}</li>
          <li>Server todos: {todos.length}</li>
          <li>Optimistic todos: {optimisticTodos.length}</li>
          <li>Pending count: {pendingTodoIds.size}</li>
        </ul>
      </div>
    </div>
  );
}
