import { Module, OnModuleInit } from '@nestjs/common';
import { TodoListResolver } from './todolist.resolver';
import { TodoListStore } from './todolist.store';

@Module({
  providers: [TodoListResolver, TodoListStore],
  exports: [TodoListStore],
})
export class TodoListModule implements OnModuleInit {
  constructor(private readonly todoListStore: TodoListStore) {}

  onModuleInit() {
    this.todoListStore.initializeStore();
  }
}
