import { Module, OnModuleInit } from '@nestjs/common';
import { BoardResolver, CellResolver } from './board.resolver';
import { BoardStore } from './board.store';

@Module({
  providers: [BoardResolver, CellResolver, BoardStore],
  exports: [BoardStore],
})
export class BoardModule implements OnModuleInit {
  constructor(private readonly boardStore: BoardStore) {}

  onModuleInit() {
    // Initialize store with seed data when module loads
    this.boardStore.initializeStore();
  }
}
