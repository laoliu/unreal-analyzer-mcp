import Parser from 'tree-sitter';

export class ExtendedParser extends Parser {  
  
  constructor() {
    super();
  }

  createQuery(queryString: string): Parser.Query {
    // Create a tree-sitter query directly from the query string
    const query = new Parser.Query(
      this.getLanguage(), 
      queryString
    );

    return query;
  }

}