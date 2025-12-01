import { Resolver, Query, Mutation, Args } from '@nestjs/graphql';
import { TodoListStore } from './todolist.store';
import { TodoList, TodoDiff, ApplyTodoDiffResponse } from './todolist.types';

@Resolver('TodoList')
export class TodoListResolver {
  constructor(private readonly todoListStore: TodoListStore) {}

  @Query('todoList')
  getTodoList(@Args('id') id: string): TodoList {
    const list = this.todoListStore.getList(id);
    if (!list) {
      throw new Error(`TodoList ${id} not found`);
    }
    return list;
  }

  @Query('todoListHistory')
  getTodoListHistory(@Args('id') id: string): TodoDiff[] {
    return this.todoListStore.getHistory(id);
  }

  @Mutation('applyTodoDiff')
  async applyTodoDiff(@Args('input') input: any): Promise<ApplyTodoDiffResponse> {
    const { listId, version, diff } = input;

    console.log(
      `Applying todo diff: ${diff.operationType} on item ${diff.itemId}`,
    );

    return this.todoListStore.applyDiff(listId, version, diff);
  }
}
