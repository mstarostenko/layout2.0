import { Module } from '@nestjs/common';
import { GraphQLModule } from '@nestjs/graphql';
import { ApolloDriver, ApolloDriverConfig } from '@nestjs/apollo';
import { ApolloServerPluginLandingPageLocalDefault } from '@apollo/server/plugin/landingPage/default';
import { join } from 'path';
import { BoardModule } from './board/board.module';
import { TodoListModule } from './todolist/todolist.module';

@Module({
  imports: [
    GraphQLModule.forRoot<ApolloDriverConfig>({
      driver: ApolloDriver,
      typePaths: ['./**/*.graphql'],
      definitions: {
        path: join(process.cwd(), 'src/graphql.ts'),
        outputAs: 'class',
      },
      playground: false,
      introspection: true,
      // Disable CSRF protection in development for Apollo Sandbox
      csrfPrevention: false,
      // Enable Apollo Sandbox
      plugins: [ApolloServerPluginLandingPageLocalDefault()],
    }),
    BoardModule,
    TodoListModule,
  ],
})
export class AppModule {}
