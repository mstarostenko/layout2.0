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
    console.log("addNewTodo(): Adding todo:", newTodo);
    startTransition(async () => {
      setOptimisticTodos(newTodo);
      await addTodo(newTodo);
      setTodos(await getTodos());
      setNewTodo("");
    });
  }

  return (
    <>
      <h1>Todos</h1>
      <ul>
        {optimisticTodos.map((todo) => (
          <li key={todo.id}>{todo.text}</li>
        ))}
      </ul>
      <div>
        <input
          type="text"
          value={newTodo}
          onChange={(e) => setNewTodo(e.target.value)}
          onKeyUp={(e) => {
            if (e.key === "Enter") {
              console.log("Adding todo:", newTodo);
              addNewTodo();
            }
          }}
        />
      </div>
    </>
  );
}
