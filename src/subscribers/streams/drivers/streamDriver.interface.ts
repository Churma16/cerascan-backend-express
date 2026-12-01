/**
 * Definition of an individual stream consumer processed by a broker driver.
 */
export interface StreamConsumerItem {
    name: string;
    groupId: string;
    handler: (payload: any) => Promise<void>;
}

/**
 * Interface contract for a stream consumer driver.
 * Isolates message broker implementation details (Kafka vs RabbitMQ Streams).
 */
export interface IStreamConsumerDriver {
    /**
     * Starts listening to the target stream and registers all consumers.
     *
     * @param streamTarget - Kafka topic name or RabbitMQ stream queue name.
     * @param consumers - List of consumers and handlers to register.
     * @returns Promise that resolves once all consumers are registered.
     */
    start(streamTarget: string, consumers: StreamConsumerItem[]): Promise<void>;
}
