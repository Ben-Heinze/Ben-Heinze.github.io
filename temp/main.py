# imports
from itertools import product
import pandas as pd 
import time
import math
import random
import copy  #used for multi-layer copy of list (i copy neural networks with this)
import numpy as np

class Node:
    def __init__(self, value, children, parents, label, delta):
        self.value = value
        self.children = children
        self.parents = parents
        self.label = label
        self.delta = delta

    def set_delta(self, delta):
        self.delta = delta
    def set_value(self, value):
        self.value = value
    def get_delta(self):
        return self.delta
    def get_value(self):
        return self.value
    def get_children(self):
        return self.children
    def get_parents(self):
        return self.parents
    def get_label(self):
        return self.label
    def __str__(self):
        return str(self.label)
    # this is so the results dont show straight memory location
    def __repr__(self):          
        return "mem_"+self.label
    
class Particle:
    def __init__(self, network, position, velocity, personal_best):
        self.network = network
        self.position = position
        self.velocity = velocity
        self.personal_best = personal_best #tup (best_network, mse)

    def set_network(self, network):
        self.network = network
        
    def set_position(self, position):
        self.position = position
    
    def set_velocity(self, velocity):
        self.velocity = velocity

    def set_personal_best(self, personal_best):
        self.personal_best = personal_best
        
    def get_network(self):
        return self.network
    
    def get_position(self):
        return self.position

    def get_velocity(self):
        return self.velocity

    def get_personal_best(self):
        return self.personal_best

    def __str__(self):
        return f"--- position:{self.position}\n--- velocity:{self.velocity}\n--- pbest: {self.personal_best}"
    # this is so the results dont show straight memory location
    def __repr__(self):
        return f"--- mem_position:{self.position}\n--- mem_velocity:{self.velocity}\n--- mem_pbest: {self.personal_best}"

    
''' Data Preprocesssing and Gathering'''

# Classification preprocessing
def get_processed_cancer():
    cancer = pd.read_csv("./datasets/classification/breast-cancer-wisconsin.data", header=None)
    cancer.columns = [ # all cat
        'id', 
        'clump_thickness', 
        'size_uniformity', 
        'shape_uniformity', 
        'marginal_adhesion', 
        'epithelial_size', 
        'bare_nuclei', 
        'bland_chromatin', 
        'normal_nucleoli', 
        'mitoses', 
        'class'
    ]
    # There are 16 missing values out of 699 instances, and all of them are in the "bare_nuclei" feature. I suggest we try multiple methods of handling this. I believe we can remove them without consequence (but analyze this more), we can fill them with it's most common value, or we can back-fill. Any missing classifications should be removed, or used to predict on.

    #told to remove sample code number:
    cancer = cancer.drop(columns=['id'])
    # omit/fill in missing values. Replacing question marks with nan values, so I can use Dropna
    cancer = cancer.replace('?', np.nan)
    cancer = cancer.dropna()
    #index doesnt reset after drop, so you need to do it manually
    cancer = cancer.reset_index(drop=True)
    #print(cancer.info()) 
    # Wont one-hot encode for ratings.
    # No need to normalize data since all ratings are 1-10. 
    return cancer

def get_processed_car():
    car = pd.read_csv("./datasets/classification/car.data", header=None)
    car.columns = [ # all cat
        'buying', 
        'maint', 
        'doors', 
        'persons', 
        'lug_boot', 
        'safety', 
        'class'
    ]
    # There is no missing data, so we won't need to fill/omit anything
    # required to treat everythin nominally
    # TODO VDM: implement later
    # one-hot:
    # temporarily remove the classification so we can one-hot encode
    car_edit = car.copy().drop(columns='class')
    # one hot encode
    p_car = pd.get_dummies(car_edit)
    # add class back to encoded df
    p_car['class'] = car['class']
    # print(p_car.info())
    return p_car

def get_processed_cong():  
    cong = pd.read_csv("./datasets/classification/house-votes-84.data", header=None)
    cong.columns = [ # all cat
        'party',
        'handicapped-infants',
        'water-project-cost-sharing',
        'adoption-of-the-budget-resolution',
        'physician-fee-freeze',
        'el-salvador-aid',
        'religious-groups-in-schools',
        'anti-satellite-test-ban',
        'aid-to-nicaraguan-contras',
        'mx-missile',
        'immigration',
        'synfuels-corporation-cutback',
        'education-spending',
        'superfund-right-to-sue',
        'crime',
        'duty-free-exports',
        'export-administration-act-south-africa',
    ]

    # store party column so we can move it to last row (this is the predictive class)
    col_to_move = cong.pop("party")

    # replcace ? with 'a' (abstain)
    cong = cong.replace('?', 'a') # assign blanks to abstain
    # create one-hot encoding 
    p_cong = pd.get_dummies(cong)
    p_cong = pd.concat([p_cong, col_to_move], axis=1)
    # print("p_cong", p_cong)
    return p_cong

def generate_classification_data():
    p_cancer = get_processed_cancer()
    p_cancer.to_csv("./datasets/processed-data/p_cancer.csv", encoding= "utf-8", index=False)

    p_car = get_processed_car()
    p_car.to_csv("./datasets/processed-data/p_car.csv", encoding= "utf-8", index=False, header=True)

    p_cong = get_processed_cong()
    p_cong.to_csv("./datasets/processed-data/p_cong.csv", encoding= "utf-8", index=False)


# Regression preprocessing
def get_processed_abalone():
    abalone = pd.read_csv("./datasets/regression/abalone.data", header=None)
    abalone.columns = [
        'sex', # cat
        'length',
        'diameter',
        'height',
        'whole_weight',
        'shucked_weight',
        'viscera_weight',
        'shell_weight',
        'rings'
    ]
    p_abalone = abalone.drop(columns=['sex'])
    return p_abalone

def get_processed_fires():
    df = pd.read_csv("./datasets/regression/forestfires.data")

    MONTHS = {
        'jan': 1, 'feb': 2, 'mar': 3, 'apr': 4, 'may': 5, 'jun': 6,
        'jul': 7, 'aug': 8, 'sep': 9, 'oct': 10, 'nov': 11, 'dec': 12
    }

    DAYS = {
        'mon': 0, 'tue': 1, 'wed': 2, 'thu': 3, 'fri': 4, 'sat': 5, 'sun': 6
    }

    # month and day cyclicity
    month = df['month'].map(MONTHS)
    day = df['day'].map(DAYS)
    df['month_sin'] = np.sin(2 * np.pi * month / 12)
    df['month_cos'] = np.cos(2 * np.pi * month / 12)
    df['day_sin'] = np.sin(2 * np.pi * day / 7)
    df['day_cos'] = np.cos(2 * np.pi * day / 7)

    # target: log transform of area
    df['log_area'] = np.log(df['area'] + 1)

    return df.drop(columns=['month', 'day', 'area'])

def get_processed_machine():# {{{ 
    machine = pd.read_csv("./datasets/regression/machine.data", header=None) 
    machine.columns = [ 'vender', # cat
        'model_name',
        'myct',
        'mmin',
        'mmax',
        'cach',
        'chmin',
        'chmax',
        'prp',
        'erp',
    ]

    return machine.drop(columns=['model_name', 'vender', 'erp'])

def generate_regression_data():
    # get dataasets
    p_abalone = get_processed_abalone()
    p_fires = get_processed_fires()
    p_machine = get_processed_machine()
    # Normalize
    p_abalone = minmax_normalize(p_abalone)
    p_fires = minmax_normalize(p_fires)
    p_machine = minmax_normalize(p_machine)
    # Save to csv
    p_abalone.to_csv("./datasets/processed-data/p_abalone.csv", encoding= "utf-8", index=False)
    p_fires.to_csv("./datasets/processed-data/p_fires.csv", encoding= "utf-8", index=False)
    p_machine.to_csv("./datasets/processed-data/p_machine.csv", encoding= "utf-8", index=False)
    return (p_abalone, p_fires, p_machine)

def get_data():
    cancer = pd.read_csv("./datasets/processed-data/p_cancer.csv", encoding= "utf-8")
    car = pd.read_csv("./datasets/processed-data/p_car.csv", encoding= "utf-8")
    cong = pd.read_csv("./datasets/processed-data/p_cong.csv", encoding= "utf-8")
    abalone = pd.read_csv("./datasets/processed-data/p_abalone.csv", encoding= "utf-8")
    fires = pd.read_csv("./datasets/processed-data/p_fires.csv", encoding= "utf-8")
    machine = pd.read_csv("./datasets/processed-data/p_machine.csv", encoding= "utf-8")
    return (cancer, car, cong, abalone, fires, machine)


''' Helpers '''
def cross_validation(df):
    results = []
    for i in range(5):
        # randomly partition df by fold partition number
        split1 = df.sample(frac=0.5)
        split2 = df.drop(split1.index)
        # Resets index (splits preserved full df's index')
        split1 = split1.reset_index(drop=True)
        split2 = split2.reset_index(drop=True)
        # add splits
        results.append((split1, split2))
        results.append((split2, split1))
    return results

def minmax_normalize(df):
    df_norm = (df - df.min()) / (df.max() - df.min())
    return df_norm
# backprop
def sigmoid(x):
    sig = 1/(1+math.exp(-x))
    return sig

def get_best_networks():
    # note: the way i coded create_network(), it add every feature column, including the target if its in the df. 
    datasets = get_data()  # (cancer, car, cong, abalone, fires, machine)     
    regression = datasets[3:] # regression datasets

    networks = []
    for index, df in enumerate(regression):
        features = df.copy()
        features.pop(features.columns[-1]) # remove target column 

        if index ==0: # Ablones best info: eta = 0.1, h1=0.5, h2=2.5 --> test_mse = 0.00586  
            network = create_network(features, hidden_layers_frac= [0.5, 2.5], output_length=1)
        if index ==1: # fires best info:   eta = 0.05, h1=1.5, h2=1.5 --> test_mse = 0.03228
            network = create_network(features, hidden_layers_frac= [1.5, 1.5], output_length=1)
        if index ==2: # machine best info: eta = 0.10, h1=2.5, h2=2.5 --> test_mse = 0.007677 
            network = create_network(features, hidden_layers_frac= [2.5, 2.5], output_length=1)
        networks.append(network) 
    return networks

def calculate_mse(network, dataset):
    #print("calc mse network:",network)
    mse = 0
    df = dataset.copy()
    shuffled_df = df.sample(frac=1, ignore_index=False)       
    for index, example in shuffled_df.iterrows():            
        # print("Starting new example")
        features = example
        target = features.pop(features.index[-1])  
        # IMPORTANT: target needs to be divided into a list to do classification output layer will have multiple nodes
        # I am not doing classificaiton, so I'm going to assume one output node
        #print(f"\n=== features === \n{features}\n")
        #print(f"=== target === \n{target}\n")

        # ''' Step 0: load values into network '''
        for index, node in enumerate(network[0]): # input layer 
            if node.get_label() != "bias":
                #print(f"example[index-1]: {features.iloc[index-1]}")
                node.set_value(features.iloc[index-1])
        #print_summary(network)

        # print('Step 1: Calculate z values (value of nodes) by summing over the value*weight of each previous node')
        for index, layer in enumerate(network[1:], start=1):
            #print(f"\n\nGathering z values for layer {index} ({len(layer)} total nodes)")

            # for h=1,...,H: get parents, calculate sum(value*weight)+bias
            for node in layer: 
                # print("node in layer {index}:",node)
                # 
                if node.get_label() != "bias": # skip bias
                    parent_edges = list(node.get_parents().items())  # [(parent_node, weight), ...]
                    # print(f"Parent edges from node {node.get_label()}:")

                    # for each parent get sum val*weight: 
                    sum_total = 0
                    for edge in parent_edges:
                        # parent_node --> child_node : weight
                        #print(f"{edge[0].get_label()} --> {node.get_label()} : {edge[1]}")                                                    
                        value = edge[0].get_value() # value of parent node
                        weight = edge[1] # weight between parent and current node
                        #print(f"parent:{edge[0].get_label()}, val:{value}, weight:{weight}"),
                        sum_total += (value*weight) 
                    #print("sum of val*weight:",sum_total)

                    # If it's the last layer, don't use sigmoid for prediction
                    if index != len(network)-1:
                        z = sigmoid(sum_total) 
                        #print(f"sigmoid'd z_val for {node.get_label()}: {z}")
                        node.set_value(z)
                    else:
                        #print("======= Step 2: Make Prediction  =========")
                        #print(f"output z_val for {node.get_label()}: {sum_total}")
                        node.set_value(sum_total)
                        mse += (target - sum_total)**2        
    return mse/len(dataset)

# genetic, pso, de
def get_weight_vector(network):
    # stores each weight between each layer (L0->L1)
    vector_list = []

    # Loop through every layer except last 
    for current_layer_index, current_layer in enumerate(network[:-1]):
        #print("current layer index:",current_layer_index)
        #next_layer = network[current_layer_index+1]

        # concatonates node's weight vector into a single list 
        layer_vector = [] 
        # print(f"layer len: {len(current_layer)}")
        # for every node in current layer, create a vector of weights
        for current_node in current_layer:                 
            child_weight_vector = list(current_node.get_children())
            #print(child_weight_vector)
            # Sort by label so the order is consistent
            child_label_vector = sorted(child_weight_vector, key=lambda child: child.label)            
            # pull weights in order
            for label in child_label_vector:
                layer_vector.append(current_node.get_children()[label]) 
            # print(f"child_weight_vector: {child_weight_vector} ({len(child_weight_vector)})")
        # print(f"len(layer_vector): {len(layer_vector)}")
        vector_list.append(layer_vector)                
    result = []
    for v in vector_list:
        result += v 
    return result
# genetic, pso, de
def set_weight_vector(network, vector_list):
    #check if vector list and network weights match size (if not, throw error)
    if len(get_weight_vector(network)) != len(vector_list):
        # If they aren't the same size, the network may be blank, so just populate it with zeros, then apply vector list
        network = randomize_weights(network, 0,0)
        if len(get_weight_vector(network)) != len(vector_list):
            print(len(get_weight_vector(network)))
            print_summary(network)
            print(len(vector_list))
            print("network weight vector and vector_list aren't the same size. Exiting.")
            exit()
    # loop through layers 
    i=0
    for layer in network:
        # loop through nodes
        for node in layer:
            #get sorted list of child weight dict (just labels)
            child_label_vector = list(node.get_children()) 
            # sort labels
            child_label_vector = sorted(child_label_vector, key=lambda child: child.label)            
            #print("vector_list_size: {len(vector_list)}")
            for child_label in child_label_vector:
                # store value in temp var                
                new_weight = vector_list[i]
                # assign vector list
                node.get_children()[child_label] = new_weight
                child_label.get_parents()[node] = new_weight                
                i+=1
    #print("set network:", get_weight_vector(network))
    return network
    #print("overflow:", len(vector_list))
# genetic, pso, de
def print_weight_vectors(weight_vector_list):
    for index, vector in enumerate(weight_vector_list):
        print(f"Vector {index} ({len(vector)}): {vector}") 
# genetic
def crossover(parent1_net, parent2_net, crossover_rate):
    p1_vec = get_weight_vector(parent1_net)
    p2_vec = get_weight_vector(parent2_net)
    #print(f"CO p1 len:{len(p1_vec)}") 
    #print(f"CO p2 len:{len(p2_vec)}") 
    child_vec = [None]*len(p1_vec) #create list of same size as 
    for i, (weight1, weight2) in enumerate(zip(p1_vec, p2_vec)):
        r = random.random() 
        # if r<crossover rate, choose parent 1. Else, choose parent 2
        if r < crossover_rate:
            child_vec[i] = weight1
            #print("p1 gene")
        else:
            child_vec[i] = weight2
            #print("p2 gene")
    #print("child vec after crossover:", child_vec)
    return child_vec
# genetic
def mutate(weight_vector, mutate_rate, mutate_interval):
    # iterate through weight vector
    for weight in weight_vector:
        do_mutation = random.random() # chooses float 0-1
        # check if mutation happens
        if do_mutation < mutate_rate:
            #print("mutation applied")
            perturbtion = random.uniform(mutate_interval[0], mutate_interval[1])
            #apply perturbtion to weight
            weight = weight+perturbtion
    return weight_vector



''' Network Creation and Testing '''
def randomize_weights(network, lower_bound, upper_bound):
    # Step 2: Randomize weights              

    for current_layer_index, current_layer in enumerate(network):
        #  Skip final output layer
        if current_layer_index == len(network)-1: 
            #print("breaking!!!!!!!!!!!!!!!!!!!")
            break
        #print("current layer index:",current_layer_index)
        # connect all nodes from this layer, to next layer unless output. Ignore bias 
        next_layer = network[current_layer_index+1]

        # print(f"size of current layer:{len(current_layer)}") 
        # print(f"size of next layer:{len(next_layer)}")      
        #print(f"Next layer:{next_layer}")      

        #print(f"assigning weights from layer {current_layer_index} --> layer {current_layer_index+1}")

        # for every node in current layer, create a weighted_edge to every node in the next layer bsides bias
        for current_node in current_layer: 
            for next_node_index, next_node in enumerate(next_layer): 
                # print(f"NEXT NODE: {next_node}")
                # skip if bias node 
                if next_node.get_label() != "bias": 

                    # get children/parent dicts to store weights in 
                    children_dictionary = current_node.get_children()
                    parent_dictionary = next_node.get_parents()
                    # generate random weight value
                    val = random.uniform(lower_bound, upper_bound)                    

                    # load value in children and parent dictionaries if value is None
                    # only do this if value is none. This is useful for attaching FFNN to trained AE later
                    if next_node not in children_dictionary:
                        children_dictionary[next_node] = val
                    if current_node not in parent_dictionary:
                        parent_dictionary[current_node] = val
                    # print(f'{weight_key} = {d[weight_key]}')
                # else:
                    # print("Skipping bias node!")  
    return network
# Dataset should not have target column when creating network      
def create_network(dataset, hidden_layers_frac, output_length):       
    #hidden_layers_length is a list of integers. The length of the list determines the number of hidden layers, and the integers in the list determine the number of nodes in each layer. The bias node will always be the first node of a layer
    
    # Dataset should not have target column when creating network      
    # Step 1: Initialize layers 
    network = [] # input layer, hidden layers, output layers  
    # Create input layer (bias + features) 
    input_layer = []
    # Create bias node
    #print("Initializing input layer...")
    bias = Node(value=1, children={}, parents=None, label="bias", delta=None)
    input_layer.append(bias)
    # create node for each feature in 
    for header in dataset.columns.tolist():
        node1 = Node(value=None, children={}, parents={}, label=header, delta=None)
        input_layer.append(node1) 
    network.append(input_layer) 
    
    # Create hidden layers (bias + tuned number)
    #print('Initializing hidden layers...')
    # if there are hidden layer inputs, create them  
    hidden_layers_length = []
    for frac in hidden_layers_frac:
        val = int(len(dataset.columns.tolist())*frac)
        hidden_layers_length.append(val)
    #print(f"hidden layer values from fractions: {hidden_layers_length}")
    if len(hidden_layers_length) > 0: 
        # Create hidden layers from list of ints
        for size in hidden_layers_length:     
            hidden_layer= []
            # create specified number of nodes
            for i in range(size):
                # first node is always a bias node
                val = None
                label = None
                if i ==0:
                    val = 1
                    label = "bias"
                else:
                    val= None 
                    label=str(i)                     
                node = Node(value=val, children={}, parents={}, label=label, delta=None)
                hidden_layer.append(node)
            network.append(hidden_layer)
    else:      
        #print("No hidden layers specified. Skipping")
        pass
        
    # Create output layer (regression just has 1)
    #print("Initializing output layer...")
    output_layer = []
    for i in range(output_length):
        node = Node(value=None, children={}, parents={}, label=str(i+1), delta=None)
        output_layer.append(node)
    network.append(output_layer)   
 
    # Step 2: Randomize weights              
    #network = randomize_weights(network, -0.01, 0.01)
    return network

def print_summary(network, edges=True):
    # Print connection:
    for index, layer in enumerate(network):
        if index==0:
            print(f"Input Layer: {len(layer)} nodes")
        elif index==len(network)-1:            
            print(f"Output Layer: {len(layer)} nodes")
        else:            
            print(f"Hidden_Layer_{index}: {len(layer)} nodes")
        if edges: 
            for node in layer:
                print(f"() Node_{node.get_label()} = {node.get_value()}")
                for key, value in node.get_children().items():
                    print(f"             curr_{node}-->next_{key}: {value}") 

def print_brief_summary(network):
    print("======== Brief Summary ==============")
    # Print connection:
    for index, layer in enumerate(network):
        if index==0:
            print(f"Input Layer: {len(layer)} nodes")
        elif index==len(network)-1:            
            print(f"Output Layer: {len(layer)} nodes")
        else:            
            print(f"Hidden_Layer_{index}: {len(layer)} nodes")
        total_edges = 0
        for node in layer:
            total_edges += len(node.get_children())    
        print(f"Total edges from layer: {total_edges}") 
    print("===================================")


''' Weight Optimization Algorithms ''' 
def backpropagation(network, dataset, learning_rate, epochs): 
    converged = False
    epoch_count = 0   
    
    record_training = [] # list of (epoch, mse) tuples to record data   
    while not converged: 
        epoch_count+=1 # increment counter
        mse = 0
        df = dataset.copy()
        shuffled_df = df.sample(frac=1, ignore_index=False)       
        # For all training example in dataset, in random order:
        for index, example in shuffled_df.iterrows():            
            # print("Starting new example")
            features = example
            target = features.pop(features.index[-1])  
            # IMPORTANT: target needs to be divided into a list to do classification output layer will have multiple nodes
            # I am not doing classificaiton, so I'm going to assume one output node
            #print(f"\n=== features === \n{features}\n")
            #print(f"=== target === \n{target}\n")
            
            # ''' Step 0: load values into network '''
            for index, node in enumerate(network[0]): # input layer 
                if node.get_label() != "bias":
                    #print(f"example[index-1]: {features.iloc[index-1]}")
                    node.set_value(features.iloc[index-1])
            #print_summary(network)
                
            # print('Step 1: Calculate z values (value of nodes) by summing over the value*weight of each previous node')
            for index, layer in enumerate(network[1:], start=1):
                #print(f"\n\nGathering z values for layer {index} ({len(layer)} total nodes)")
                
                # for h=1,...,H: get parents, calculate sum(value*weight)+bias
                for node in layer: 
                    # print("node in layer {index}:",node)
                    # 
                    if node.get_label() != "bias": # skip bias
                        parent_edges = list(node.get_parents().items())  # [(parent_node, weight), ...]
                        # print(f"Parent edges from node {node.get_label()}:")
                        
                        # for each parent get sum val*weight: 
                        sum_total = 0
                        for edge in parent_edges:
                            # parent_node --> child_node : weight
                            #print(f"{edge[0].get_label()} --> {node.get_label()} : {edge[1]}")                                                    
                            value = edge[0].get_value() # value of parent node
                            weight = edge[1] # weight between parent and current node
                            #print(f"parent:{edge[0].get_label()}, val:{value}, weight:{weight}"),
                            sum_total += (value*weight) 
                        #print("sum of val*weight:",sum_total)
                 
                        # If it's the last layer, don't use sigmoid for prediction
                        if index != len(network)-1:
                            z = sigmoid(sum_total) 
                            #print(f"sigmoid'd z_val for {node.get_label()}: {z}")
                            node.set_value(z)
                        else:
                            #print("======= Step 2: Make Prediction  =========")
                            #print(f"output z_val for {node.get_label()}: {sum_total}")
                            node.set_value(sum_total)
                    else:
                        #print("z_val for bias: 1 (this print statement is hardcoded)") 
                        pass
                       
            #print_summary(network) 
            #print("======= STEP 3: CALCULATE DELTAS ========")
            '''Step 3: Calculate Error. 
                #IMPORTANT: Since this is only regression with one output layer, i'm going to hardcode this so there is only one node. This needs to be updated for classifications
                
                The delta update takes the form of: learning_rate*delta*weight*input_values. We will caclualte that delta first, then apply tyhe multiplcation of learning rate and input values later.
                '''
            # If you wanted to add minibatching, this is where you do it
              
            #print("reversed network")
            # Now that we have z values (including prediction), calculate MSE 
            network.reverse() # reverses list so we go from output layer to input layer  
            reversed_network = network # rename network to remind me its reversed
            #print("\nRN2",network)
            
            
            # TODO IMPORTANT: 
            # calculate change in output layer
            for node in reversed_network[0]: # calculate change
                difference = target - node.get_value() # calculate difference from prediction
                mse += difference**2
                #print(f"difference for output {node}: {difference} ({target}-{node.get_value()})")
                node.set_delta(difference)

            # calculate deltas k
            #print("Calculating deltas for hidden layers") 
            # loop through every hidden layer
            for hidden_layer in reversed_network[1:-1]: 
                #print(f"hidden layer: {hidden_layer}")
                # for every node in hidden layer:
                for node in hidden_layer:
                    # skip bias nodes
                    if node.get_label() != "bias":
                        #print(node)
                        # sum of each child's delta times the weight of that delta
                        blame = 0
                        for child, weight in node.get_children().items():
                            blame += child.get_delta()*weight
                            #print(f"blame:{blame}  <-- {child.get_delta()}*{weight}")
                        derivative = node.get_value()*(1-node.get_value())# sigmoid slope
                        delta = blame*derivative
                        node.set_delta(delta) 
            
            #print("STEP 4: Commit the weight changes")
            #print("step 4 network:",network)
            # loop through every node except output
            for layer in reversed_network[:-1]: 
                #print("layer:", layer)
                for node in layer:
                    #print("- node:",node)
                    for parent in node.get_parents():
                        #print(f"--- parent:, {parent}={parent.get_value()}")
                        weight_change = learning_rate*node.get_delta()*parent.get_value()
                        #print("--- weight change:", weight_change)
                        # update parent's children-dictionary
                        child_dict =parent.get_children()
                        child_dict[node] = child_dict[node]+weight_change
                        # update node's parents-dictionary weight
                        parent_dict =node.get_parents()
                        parent_dict[parent] = parent_dict[parent]+ weight_change 
            # un-reverse network
            reversed_network.reverse()
            network = reversed_network
        mse = mse/len(dataset)
        print(f"epoch: {epoch_count}, bp_MSE: {round(mse, 6)}")
        record_training.append((epoch_count, mse))
        # convergent condition 
        if epoch_count >= epochs:
            converged = True                    
    return network, record_training

'''
Matt used the following hyperparameters:
    pop_size = 10
    crossover = 0.25, 0.75
    mutation = 0.25, 0.75 (waaayyy too high imo) 

Im gonna do random search
'''
def genetic(unweighted_network, 
            dataset_label,
            cv_number,#
            train_ds, #dataset
            test_ds,
            epochs=50,
            elitest_threshold = .5, # Select this percent of the top performers
            population_size=10, 
            initial_weight_interval = [-1,1], #interval to sample from for initial weights of population
            crossover_rate = 0.5, # chance a weight from the parents crossover to child 
            mutation_rate = 0.05, # chance a weight is perturbed
            mutation_interval=[-0.05, 0.05], # range to perturb a weight 
            ):
    results = []
    # save best in population for result              
    best_in_population = None
    best_mse = 99999 #(arbitrarily high so it get gets replaced)    
    
    # Step 1: Create population of networks (only difference is weights)
    population = [] # [(network, fitness), ...]
    for i in range(population_size):        
        blank_network = copy.deepcopy(unweighted_network)        
        species_net = randomize_weights(blank_network, initial_weight_interval[0], initial_weight_interval[1])
        mse = calculate_mse(species_net, train_ds)
        if mse < best_mse:
            best_mse = mse
            best_in_population = species_net
        population.append((species_net, mse))  
        
    
    # Loop until convergence condition
    converged = False
    count = 0
    while not converged:                   
        # Step 2: Remove bottomfeeders from elitest population
        # sort best-to-worst by MSE
        sorted_pop = sorted(population, key=lambda x: x[1]) 
        cutoff = int(population_size*elitest_threshold) # 10 * 0.5 = 5
        #print("cutoff:",cutoff)
        #print("sorted pop",len(sorted_pop))
        purged_population = sorted_pop[:cutoff]
        # for p in purged_population:
        #     print("purged MSE:",p[1])
 
        # Step 4: Repopulate purged population with crossover/mutation until population size is reached
        while len(purged_population) <= population_size:
            #select two random parents from elite population
            parent1 = random.choice(purged_population) #(network, fitness)
            parent2 = random.choice(purged_population) #(network, fitness)
            # dont allow self replication
            while parent1 == parent2:
                #print("same parent selected")
                parent2 = random.choice(purged_population) 
                        
            new_child_weight_vector = crossover(parent1[0], parent2[0], 0.5) #crossover returns weight vector
            new_child_weight_vector = mutate(new_child_weight_vector, mutation_rate, mutation_interval)  #returns weight vector      
            # create network with new weights
            blank_child_network = copy.deepcopy(unweighted_network)            
            # apply weights to empty child network
            child_network = set_weight_vector(blank_child_network, new_child_weight_vector)
            # test fitness of child
            child_mse = calculate_mse(child_network, train_ds)
            #if better global network is found, save it
            if child_mse < best_mse:
                #print(f"new best found: {child_mse}")
                best_mse = child_mse
                best_in_population = child_network
            purged_population.append((child_network, child_mse)) # add child to populationn
        population = purged_population
        #print(count)
        if count == epochs:
            converged = True
        count += 1 
        
    print("End GA.")   
    test_mse = calculate_mse(best_in_population, test_ds) 
    print(f"Test GA MSE: {test_mse}")
    result_row = f"{dataset_label}, ga, {cv_number},{epochs}, {elitest_threshold}, {population_size}, {crossover_rate}, {mutation_rate}, {mutation_interval[0]};{mutation_interval[1]}, {test_mse}\n"
    print(result_row)
           
    return best_in_population, result_row 
    #         # mutate child 
    #         # add child to new populationn
    #         #if len(new_population)== population_size, break
    # #return population
    # pass

                        
'''
Matt used 
    intertia = 0.25, 0.75
    CUR = 1, 3 (cognitive update rate: pull towards particles own best)
    SUR = 1, 3 (social update rate: pull towards swarms best)
    No velocity cap?  
'''
def pso(unweighted_network,
        ds_label, # dataset label
        cv_index, # cv number
        train_ds,
        test_ds,
        epochs, # number of epochs for convergence
        population_size,
        initial_weight_interval=[-1,1],
        inertia = 0.75, #intertia
        cur= 1, #  cognitive update rate
        sur = 1, # social update rate
        v_cap = 0.5 # velocity cap
    ):
    # initialize swarm with random weights (aka position), small velocity, and set personal best to initial weight vector
    swarm = [] #[(particle, fitness),...]
    swarm_best_vector = None  # store best particle network
    swarm_best_mse = 9999  # assign swarms best mse
    
    initial_velocity_value = random.uniform(-v_cap, v_cap)
    #velocity is a vector 
        
    count = 0
    
    # Step 1: Create population of networks (only difference is weights)
    for i in range(population_size):
        blank_network = copy.deepcopy(unweighted_network) # copy network s.t. og doesnt change
        # create network with randomized "positions"
        particle_net = randomize_weights(blank_network, initial_weight_interval[0], initial_weight_interval[1])
        #calc MSE for fitness
        mse = calculate_mse(particle_net, train_ds)
        
        # Get position and velocity
        position = get_weight_vector(particle_net).copy()
        velocity = []
        for _ in range(len(position)):
            velocity.append(random.uniform(-v_cap, v_cap))
            
        # print(f"position ({len(position)}): {position}")
        # print(f"velocity ({len(velocity)}): {velocity}")
        # create Particle object  
        particle = Particle(network=particle_net, position=position, velocity=velocity, personal_best=(position,mse)) 
        
        # If mse is better than swarm best, set it
        if mse < swarm_best_mse:
            swarm_best_mse = mse
            swarm_best_vector = position
        # append particle
        swarm.append(particle)  
    #print("Starting main loop")
    # Repeat
    converged = False
    while not converged:
        #for each particle again:
        for particle in swarm:
            # for each weight, pbest_weight, gbest_weight, velocity in particle:
            # Update Velocity
            for index, (w, pbest_w, gbest_w, velocity) in enumerate(zip(particle.get_position(), 
                                                    particle.get_personal_best()[0], 
                                                    swarm_best_vector, 
                                                    particle.get_velocity())): 
                # print(f"w: {w} | pbest_w: {pbest_w} | gbest_w: {gbest_w} | velocity: {velocity}")
                         
                # Update Velocity
                # randomly assign weight
                r1 = random.random()                
                r2 = random.random() 
                p_inertia = inertia*velocity
                cognitive_pull = cur*r1*(pbest_w-w)
                social_pull = sur*r2*(gbest_w-w)
                velocity_update = p_inertia + cognitive_pull + social_pull
                # clamp velocity
                if velocity_update < -v_cap:
                    velocity_update = -v_cap
                elif velocity_update > v_cap:
                    velocity_update = v_cap
                # Apply Velocity Update
                particle.get_velocity()[index] = velocity_update                
                
            # Update Position 
            new_position = []
            for pos, vel in zip(particle.get_position(), particle.get_velocity()):
                new_position.append(pos+vel)
            # Apply poisition update
            particle.set_position(new_position)


            # Create network with new weights
            particle_network = copy.deepcopy(unweighted_network) # Get blank network       
            particle_network = set_weight_vector(particle_network, new_position)
            # Judge fitness
            mse = calculate_mse(particle_network, train_ds)
            
            # if fitness is better than personal/global then reassign
            if mse < particle.get_personal_best()[1]:
                particle.set_personal_best((new_position,mse))
            if mse < swarm_best_mse:
                print(f"New swarm best: {mse}")
                swarm_best_mse = mse
                swarm_best_vector = new_position            

        if count==epochs:
            converged = True
        count +=1
    print("pso done.")
    best_network = copy.deepcopy(unweighted_network)
    best_network = set_weight_vector(best_network, swarm_best_vector)
    test_mse = calculate_mse(best_network, test_ds)
    print(f"Test PSO MSE: {test_mse}")
    row_result = f"{ds_label},pso,{cv_index},{epochs},{population_size},{inertia},{cur},{sur},{v_cap},{test_mse}\n"
    
    header = f"dataset,alg,cv_number,epochs,population_size,interia,cur,sur,v_cap,test_mse\n"
    print(row_result)
    return swarm_best_vector, row_result



def diff_evo(unweighted_network,
        ds_label, # dataset label
        cv_index, # cv number
        train_ds,
        test_ds,
        epochs, # number of epochs for convergence
        population_size,
        initial_weight_interval=[-1,1],
        crossover_prob = 0.5,
        scaling_factor = 0.5, #beta 
    ): 
    count = 0
    
    population = [] 
    # Step 1: Create population of networks (only difference is weights)
    for i in range(population_size):
        blank_network = copy.deepcopy(unweighted_network) # copy network s.t. og doesnt change
        # create network with randomized weights
        network = randomize_weights(blank_network, initial_weight_interval[0], initial_weight_interval[1])
        #calc MSE for fitness
        mse = calculate_mse(network, train_ds)
        animal = (get_weight_vector(network), mse)
        population.append(animal)    
    

    for pop_index, x_target_tup in enumerate(population):
        x_target = x_target_tup[0] # weight vector 
        parent_mse = x_target_tup[1]
        # Mutation step: select three distinct vectors
        # selected vectors must be unique
        pop_subset = random.sample(population, 3)         
        while x_target in pop_subset:            
            #print("target was in vector. Selecting new sample...")
            pop_subset = random.sample(population, 3)          
               
        # Build donor vector with mutation
        donor = [] 
        for index, (x_t, x1, x2, x3) in enumerate(zip(x_target, pop_subset[0][0], pop_subset[1][0], pop_subset[2][0])):
            # print(f"{index}: x_t={x_t} | x1={x1} | x2={x2} | x3={x3}")
            v = x1 + scaling_factor*(x2-x3) 
            donor.append(v)
        
        # crossover
        crossovered = []
        for x_t, d in zip(x_target, donor):
            co = random.random()
            if co < crossover_prob:
                crossovered.append(x_t)
            else: 
                crossovered.append(d)
        
        # test if new child is better than parent
        child_network = copy.deepcopy(unweighted_network)
        child_network = set_weight_vector(child_network, crossovered)
        child_mse = calculate_mse(child_network, train_ds)
        #print("childmse:",child_mse)
        
        # if child performs better, replace parent 
        if child_mse < parent_mse:
            #print("child vector performed better than parent. Replacing...")
            population[pop_index] = (crossovered, child_mse)
        
    # Repeat
    converged = False
    while not converged:
        if count==epochs:
            converged = True
        count +=1        
        pass 
    
    # Get best from population 
    sorted_population = sorted(population, key=lambda x: x[1])
    best_network = copy.deepcopy(unweighted_network)
    best_network = set_weight_vector(best_network, sorted_population[0][0]) 
    print("de done.")
    test_mse = calculate_mse(best_network, test_ds)
    print(f"Test DE MSE: {test_mse}")
    row_result = f"{ds_label},de,{cv_index},{epochs},{population_size},{crossover_prob},{scaling_factor},{test_mse}\n"

    print(row_result)
    return best_network, row_result    
    # return swarm_best_vector, row_result



''' Run functions '''           
def run_genetic():  
    # get data
    datasets = get_data()  # (cancer, car, cong, abalone, fires, machine) 
    datasets = datasets[3:] # regression datasets     
    # get hyperparameters
    pop_size=10 
    mut_interval = [-0.05, 0.05],[-0.1, 0.1]
    co_rate = [0.3, 0.5, 0.7] #crossover rate
    mut_rate = [0.05, 0.1] 
    # get networks
    nets = get_best_networks() 
    abalone_net = nets[0]
    fires_net = nets[1]
    machines_net = nets[2]
   
    # write to file
    with open("results/ga_results.csv", "w", encoding="utf-8") as file:
        header = "dataset,alg,cv_number,epochs,elitest_threshold,population_size,crossover_rate,mutation_rate,mutation_interval,test_mse\n"
        print(header)
        file.write(header)                
        
        network = None
        
        for co_r, mut_r, mut_i in product(co_rate, mut_rate, mut_interval):  
            print("crossover rate:",co_r)
            print("mutation_rate:",mut_r)
            print("mutation_interval",mut_i)
     
            ds_label = "None"
            for dataset_index, regression_dataset in enumerate(datasets):
                # get CVs
                cross_val = cross_validation(regression_dataset)
                # assign dataset label and network based on id
                if dataset_index == 0:
                    ds_label = "abalone"
                    network = abalone_net
                elif dataset_index == 1:
                    ds_label = "fires"
                    network = fires_net
                elif dataset_index == 2:
                    ds_label = "machine"
                    network = machines_net    
                for cv_index, cv in enumerate(cross_val):
                    # separate train/test data
                    train_ds = cv[0]
                    test_ds = cv[1]
                    # train genetic algorithm        
                    beginning = time.perf_counter() 
                    best_net, results = genetic(network, 
                            ds_label,
                            cv_index,
                            train_ds, 
                            test_ds,
                            population_size=10, 
                            initial_weight_interval=[-1,1],
                            crossover_rate = co_r, 
                            mutation_rate = mut_r, 
                            mutation_interval = mut_i
                    )
                    file.write(results)
                    end = time.perf_counter() 
                    elapsed = end-beginning
                    print("time for CV:", elapsed/60)
                    # print("exiting soon for testing purposes. Delete this for full run. Exiting.")
                    # exit()            
    
def run_pso():
    # get regression datasets
    datasets = get_data()  # (cancer, car, cong, abalone, fires, machine)
    datasets = datasets[3:] # regression datasets
    # get hyperparameters
    intertia = [0.25, 0.75] 
    cur= [1, 3] # self best pull
    sur = [1, 3] #swarm best pull
    v_caps = [0.25, 0.5]
    # get networks
    nets = get_best_networks()
    abalone_net = nets[0]
    fires_net = nets[1]
    machines_net = nets[2]
    # write to file
    with open("results/pso_results.csv", "w", encoding="utf-8") as file:
        header = f"dataset,alg,cv_number,epochs,population_size,interia,cur,sur,v_cap,test_mse\n"
        print(header)
        file.write(header)

        network = None
        for inrta, c, s, cap in product(intertia, cur, sur, v_caps):
            print("inertia:",inrta)
            print("cog update rate:",c)
            print("social update rate:",s)
            print("v_cap:",cap)

            ds_label = "None"
            for dataset_index, regression_dataset in enumerate(datasets):
                # get CVs
                cross_val = cross_validation(regression_dataset)
                # set appropriate dataset label and network
                if dataset_index == 0:
                    ds_label = "abalone"
                    network = abalone_net
                elif dataset_index == 1:
                    ds_label = "fires"
                    network = fires_net
                elif dataset_index == 2:
                    ds_label = "machine"
                    network = machines_net
                for cv_index, cv in enumerate(cross_val):
                    # separate train/test data
                    train_ds = cv[0]
                    test_ds = cv[1] 
                    # train genetic algorithm
                    beginning = time.perf_counter()
                    best_net, results = pso(network,
                                    ds_label,
                                    cv_index,
                                    train_ds,
                                    test_ds,
                                    epochs=50,
                                    population_size=10,
                                    initial_weight_interval=[-1, 1],
                                    inertia=inrta,
                                    cur=c, #cognitive update rate
                                    sur=s, #social update rate
                                    v_cap=cap,# velocity cap
                                )
                    file.write(results)
                    end = time.perf_counter()
                    elapsed = end-beginning
                    print("time for CV:", elapsed/60)
                    # print("exiting from run_pso for testing purposes. Delete this for full run. Exiting.")
                    # exit()

def run_diff_evo():
    # get regression datasets
    datasets = get_data()  # (cancer, car, cong, abalone, fires, machine)
    datasets = datasets[3:] # regression datasets
    # get hyperparameters
    crossover_prob = [0.25, 0.5, 0.75]  # alpha
    scale_factor = [0.5, 1, 1.5, 2] #beta

    # get networks
    nets = get_best_networks()
    abalone_net = nets[0]
    fires_net = nets[1]
    machines_net = nets[2]
    # write to file
    with open("results/de_results.csv", "w", encoding="utf-8") as file:
        header = "dataset,alg,cv_number,epochs,population_size,crossover_prob,scaling,test_mse\n"
        print(header)
        file.write(header)

        network = None
        for alpha, beta in product(crossover_prob, scale_factor):
            print("crossover prob:",alpha)
            print("scale factor:",beta)

            ds_label = "None"
            for dataset_index, regression_dataset in enumerate(datasets):
                # get CVs
                cross_val = cross_validation(regression_dataset)
                # set appropriate dataset label and network
                if dataset_index == 0:
                    ds_label = "abalone"
                    network = abalone_net
                elif dataset_index == 1:
                    ds_label = "fires"
                    network = fires_net
                elif dataset_index == 2:
                    ds_label = "machine"
                    network = machines_net
                for cv_index, cv in enumerate(cross_val):
                    # separate train/test data
                    train_ds = cv[0]
                    test_ds = cv[1] 
                    # train genetic algorithm
                    beginning = time.perf_counter()
                    best_net, results = diff_evo(network,
                                    ds_label,
                                    cv_index,
                                    train_ds,
                                    test_ds,
                                    epochs=50,
                                    population_size=10,
                                    initial_weight_interval=[-1, 1],
                                    crossover_prob = alpha,
                                    scaling_factor = beta
                                )
                    file.write(results)
                    end = time.perf_counter()
                    elapsed = end-beginning
                    print("time for CV:", elapsed/60)
                    # print("exiting from run_de for testing purposes. Delete this for full run. Exiting.")
                    # exit()


def run_backprop(): 
    datasets = get_data()  # (cancer, car, cong, abalone, fires, machine) 
    datasets = datasets[3:] # regression datasets
    # get best networks for each
    nets = get_best_networks()
   
    #hyperparamters
    learning_rates = [0.01]#, 0.05, 0.1]    

    # eta = random.choice(learning_rate)
    # ae_size = random.choice(ae_fractions)*hidden_layer_fraction
    epochs = 50
    # The context manager automatically closes the file at the end of the block
    with open("bp_results.csv", "a", encoding="utf-8") as file:
        file.write("dataset,cv_index,learning_rate,epochs,test_mse\n")
        for dataset_index, dataset in enumerate(datasets):                            
            cross_validation1 = cross_validation(dataset)             
            ds_label = None
            network = None
            if dataset_index ==0:
                ds_label = "abalone"
                network =  nets[0]               
            if dataset_index ==1:
                ds_label = "fires"
                network =  nets[1]               
            if dataset_index ==2:
                ds_label = "machine"
                network =  nets[2]               
                                                                
            # for each learning rate
            for eta in learning_rates:    
                for cv_index, cv in enumerate(cross_validation1):                                            
                    # Network 1
                    train_ds = cv[0]
                    test_ds = cv[1]
                    features = train_ds.copy()
                    features.pop(features.columns[-1])

                    trained_network, record = backpropagation(network, train_ds, eta, epochs)
                    mse = calculate_mse(trained_network, test_ds) 
                    file.write(f"{ds_label},{cv_index},{eta},{epochs},{mse}\n")                     
                    print(f"{ds_label},{cv_index},{eta},{epochs},{mse}\n")                     


                    
''' Main '''
def main():    
    run_diff_evo()
    # run_genetic()  
    # run_pso()                   
    # run_backprop()
main()

