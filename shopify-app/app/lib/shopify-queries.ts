/**
 * GraphQL Admin API. Kun felter, appen regner med: ingen kunder, navne, adresser, mail eller telefon.
 * Grænserne holder hver forespørgsel under Shopifys loft for forespørgselsomkostning.
 */
export const PERIOD_ORDERS_QUERY = `#graphql
  query ReelPeriodOrders($query: String!, $after: String) {
    orders(first: 5, after: $after, query: $query, sortKey: PROCESSED_AT, reverse: true) {
      nodes {
        id
        name
        processedAt
        test
        displayFinancialStatus
        taxesIncluded
        totalPriceSet { shopMoney { amount currencyCode } }
        totalTaxSet { shopMoney { amount currencyCode } }
        lineItems(first: 5) {
          pageInfo { hasNextPage }
          nodes {
            id
            name
            title
            sku
            quantity
            currentQuantity
            originalTotalSet { shopMoney { amount currencyCode } }
            discountAllocations { allocatedAmountSet { shopMoney { amount currencyCode } } }
            taxLines { priceSet { shopMoney { amount currencyCode } } }
            product { id }
            variant { inventoryItem { updatedAt unitCost { amount currencyCode } } }
          }
        }
        shippingLines(first: 3) {
          pageInfo { hasNextPage }
          nodes {
            title
            isRemoved
            discountedPriceSet { shopMoney { amount currencyCode } }
            taxLines { priceSet { shopMoney { amount currencyCode } } }
          }
        }
        transactions(first: 10) {
          kind
          status
          gateway
          fees {
            amount { amount currencyCode }
            taxAmount { amount currencyCode }
          }
        }
        refunds(first: 1) { id }
      }
      pageInfo { hasNextPage endCursor }
    }
  }`;

export const ORDER_QUERY = `#graphql
  query ReelOrder($id: ID!) {
    order(id: $id) {
      id
      name
      processedAt
      test
      displayFinancialStatus
      taxesIncluded
      totalPriceSet { shopMoney { amount currencyCode } }
      totalTaxSet { shopMoney { amount currencyCode } }
      lineItems(first: 40) {
        pageInfo { hasNextPage }
        nodes {
          id
          name
          title
          sku
          quantity
          currentQuantity
          originalTotalSet { shopMoney { amount currencyCode } }
          discountAllocations { allocatedAmountSet { shopMoney { amount currencyCode } } }
          taxLines { priceSet { shopMoney { amount currencyCode } } }
          product { id }
          variant { inventoryItem { updatedAt unitCost { amount currencyCode } } }
        }
      }
      shippingLines(first: 10) {
        pageInfo { hasNextPage }
        nodes {
          title
          isRemoved
          discountedPriceSet { shopMoney { amount currencyCode } }
          taxLines { priceSet { shopMoney { amount currencyCode } } }
        }
      }
      transactions(first: 50) {
        kind
        status
        gateway
        fees {
          amount { amount currencyCode }
          taxAmount { amount currencyCode }
        }
      }
    }
  }`;

export const REFUNDS_QUERY = `#graphql
  query ReelRefunds($id: ID!) {
    order(id: $id) {
      refunds(first: 10) {
        id
        createdAt
        totalRefundedSet { shopMoney { amount currencyCode } }
        refundLineItems(first: 15) {
          pageInfo { hasNextPage }
          nodes {
            quantity
            restockType
            subtotalSet { shopMoney { amount currencyCode } }
            totalTaxSet { shopMoney { amount currencyCode } }
            lineItem { id }
          }
        }
      }
    }
  }`;
