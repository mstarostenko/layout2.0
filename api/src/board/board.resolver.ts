import { Resolver, Query, Mutation, Args, ResolveField, Parent } from "@nestjs/graphql";
import { BoardStore } from "./board.store";
import {
  Imprint,
  AreaChange,
  RowChange,
  SectionChange,
  ApplyBoardChangesResponse,
  Cell,
  Tile,
} from "./board.types";

@Resolver("Board")
export class BoardResolver {
  constructor(private readonly boardStore: BoardStore) {}

  @Query("imprint")
  imprint(@Args("id") id: string): Imprint {
    return this.boardStore.getImprint(id);
  }

  /**
   * Apply area changes (PLACE_TILE | RESIZE_TILE | REMOVE_TILE | SWAP_TILE)
   * Uses batch format with transaction semantics
   */
  @Mutation("applyAreaChanges")
  applyAreaChanges(@Args("input") input: any): ApplyBoardChangesResponse {
    const { imprintId, version, diff } = input;

    // biome-ignore lint/suspicious/noConsole: Debug logging
    console.log(`[applyAreaChanges] Imprint ${imprintId} - Version: ${version}, Operation: ${diff.meta.operationType}`);

    return this.boardStore.applyAreaChangesBatch(imprintId, version, diff);
  }

  /**
   * Apply row changes (INSERT_ROW | REMOVE_ROW)
   * Uses batch format with transaction semantics
   */
  @Mutation("applyRowChanges")
  applyRowChanges(@Args("input") input: any): ApplyBoardChangesResponse {
    const { imprintId, version, diff } = input;

    // biome-ignore lint/suspicious/noConsole: Debug logging
    console.log(`[applyRowChanges] Imprint ${imprintId} - Version: ${version}, Operation: ${diff.meta.operationType}`);

    return this.boardStore.applyRowChangesBatch(imprintId, version, diff);
  }

  /**
   * Apply section changes (INSERT_SECTION | REMOVE_SECTION)
   * Uses batch format with transaction semantics
   */
  @Mutation("applySectionChanges")
  applySectionChanges(@Args("input") input: any): ApplyBoardChangesResponse {
    const { imprintId, version, diff } = input;

    // biome-ignore lint/suspicious/noConsole: Debug logging
    console.log(`[applySectionChanges] Imprint ${imprintId} - Version: ${version}, Operation: ${diff.meta.operationType}`);

    return this.boardStore.applySectionChangesBatch(imprintId, version, diff);
  }
}

/**
 * Field resolvers for Cell type
 * Transforms flat Cell structure {x, rowId, tileArea} to nested {position: {x, rowId}, tileArea}
 */
@Resolver("Cell")
export class CellResolver {
  @ResolveField("position")
  position(@Parent() cell: Cell) {
    return {
      x: cell.x,
      rowId: cell.rowId,
    };
  }
}
