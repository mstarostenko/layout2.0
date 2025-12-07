import { Module, OnModuleInit } from '@nestjs/common';
import { BoardResolver, CellResolver, TileResolver } from './board.resolver';
import { BoardStore } from './board.store';

@Module({
  providers: [BoardResolver, CellResolver, TileResolver, BoardStore],
  exports: [BoardStore],
})
export class BoardModule implements OnModuleInit {
  constructor(private readonly boardStore: BoardStore) {}

  onModuleInit() {
    // Initialize store with seed data when module loads
    this.boardStore.initializeStore();
  }
}
